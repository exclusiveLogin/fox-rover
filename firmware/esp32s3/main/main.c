#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/task.h"

#include "esp_app_desc.h"
#include "esp_event.h"
#include "esp_http_client.h"
#include "esp_http_server.h"
#include "esp_https_ota.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_ota_ops.h"
#include "esp_system.h"
#include "esp_wifi.h"
#include "nvs_flash.h"
#include "sdkconfig.h"

#include "drive.h"
#include "led.h"
#include "link_guard.h"
#include "udp_link.h"

#define TAG "fox_rover"

static EventGroupHandle_t s_wifi_events;
#define WIFI_CONNECTED_BIT BIT0

/* ── Wi-Fi ─────────────────────────────────────────────────────────── */

static void wifi_event_handler(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        ESP_LOGW(TAG, "wifi: disconnected, reconnecting");
        xEventGroupClearBits(s_wifi_events, WIFI_CONNECTED_BIT);
        led_set_wifi(false);
        esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *e = (ip_event_got_ip_t *)data;
        ESP_LOGI(TAG, "wifi: got ip " IPSTR, IP2STR(&e->ip_info.ip));
        xEventGroupSetBits(s_wifi_events, WIFI_CONNECTED_BIT);
        led_set_wifi(true);
    }
}

static void wifi_start(void)
{
    s_wifi_events = xEventGroupCreate();

    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_t *netif = esp_netif_create_default_wifi_sta();
    ESP_ERROR_CHECK(esp_netif_set_hostname(netif, CONFIG_FOX_HOSTNAME));

    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));

    ESP_ERROR_CHECK(esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID,
                                                        wifi_event_handler, NULL, NULL));
    ESP_ERROR_CHECK(esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP,
                                                        wifi_event_handler, NULL, NULL));

    wifi_config_t cfg = {
        .sta = {
            .ssid = CONFIG_FOX_WIFI_SSID,
            .password = CONFIG_FOX_WIFI_PASSWORD,
            // AP на Pi (NetworkManager) рекламирует WPA/WPA2 — принимаем всё, что не открытое
            .threshold.authmode = WIFI_AUTH_WPA_PSK,
        },
    };
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &cfg));
    ESP_ERROR_CHECK(esp_wifi_start());

    ESP_LOGI(TAG, "wifi: connecting to %s", CONFIG_FOX_WIFI_SSID);
}

/* ── OTA ───────────────────────────────────────────────────────────── */

typedef struct {
    char url[256];
} ota_arg_t;

/* прогресс OTA для GET /api/ota/status */
static volatile int s_ota_active = 0;
static volatile int s_ota_read = 0;
static volatile int s_ota_total = -1;
static volatile int s_ota_phase = 0; /* 0 idle, 1 download, 2 rebooting */

static void ota_task(void *arg)
{
    ota_arg_t *a = (ota_arg_t *)arg;
    s_ota_active = 1;
    s_ota_phase = 1;
    s_ota_read = 0;
    s_ota_total = -1;
    led_blue_flash(150);
    ESP_LOGI(TAG, "ota: start %s", a->url);

    esp_http_client_config_t http = {
        .url = a->url,
        .timeout_ms = 15000,
        .keep_alive_enable = true,
    };
    esp_https_ota_config_t cfg = {
        .http_config = &http,
    };

    esp_https_ota_handle_t handle = NULL;
    esp_err_t err = esp_https_ota_begin(&cfg, &handle);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "ota: begin failed: %s", esp_err_to_name(err));
        s_ota_active = 0;
        s_ota_phase = 0;
        free(a);
        vTaskDelete(NULL);
        return;
    }

    int total = esp_https_ota_get_image_size(handle);
    if (total > 0) {
        s_ota_total = total;
    }

    while (1) {
        err = esp_https_ota_perform(handle);
        int rd = esp_https_ota_get_image_len_read(handle);
        if (rd > 0) {
            s_ota_read = rd;
        }
        if (err == ESP_OK) {
            break;
        }
        /* IDF 5+: IN_PROGRESS = кусок записан, продолжаем; EAGAIN = данных пока нет */
        if (err == ESP_ERR_HTTPS_OTA_IN_PROGRESS || err == ESP_ERR_HTTP_EAGAIN) {
            continue;
        }
        break;
    }
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "ota: perform failed: %s", esp_err_to_name(err));
        s_ota_active = 0;
        s_ota_phase = 0;
        esp_https_ota_abort(handle);
        free(a);
        vTaskDelete(NULL);
        return;
    }
    if (!esp_https_ota_is_complete_data_received(handle)) {
        ESP_LOGE(TAG, "ota: incomplete image");
        s_ota_active = 0;
        s_ota_phase = 0;
        esp_https_ota_abort(handle);
        free(a);
        vTaskDelete(NULL);
        return;
    }

    /* все байты получены: дальше проверка образа, переключение слота и ребут */
    s_ota_phase = 2;

    err = esp_https_ota_finish(handle);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "ota: finish failed: %s", esp_err_to_name(err));
        s_ota_active = 0;
        s_ota_phase = 0;
        free(a);
        vTaskDelete(NULL);
        return;
    }

    ESP_LOGI(TAG, "ota: ok, rebooting into new image");
    free(a);
    vTaskDelay(pdMS_TO_TICKS(500));
    esp_restart();
}

/* ── HTTP ──────────────────────────────────────────────────────────── */

static esp_err_t version_handler(httpd_req_t *req)
{
    const esp_app_desc_t *app = esp_app_get_description();
    const esp_partition_t *running = esp_ota_get_running_partition();

    char buf[320];
    snprintf(buf, sizeof(buf),
             "{\"name\":\"%s\",\"version\":\"%s\",\"idf\":\"%s\","
             "\"partition\":\"%s\",\"ota_url\":\"%s\"}\n",
             app->project_name, app->version, app->idf_ver,
             running ? running->label : "?", CONFIG_FOX_OTA_URL);

    httpd_resp_set_type(req, "application/json");
    return httpd_resp_sendstr(req, buf);
}

static esp_err_t ota_status_handler(httpd_req_t *req)
{
    int rd = s_ota_read;
    int total = s_ota_total;
    int pct = -1;
    if (total > 0) {
        long long p = (100LL * rd) / total;
        pct = p > 100 ? 100 : (int)p;
    }

    char buf[192];
    snprintf(buf, sizeof(buf),
             "{\"active\":%s,\"phase\":%d,\"read\":%d,\"total\":%d,\"percent\":%d}\n",
             s_ota_active ? "true" : "false", s_ota_phase, rd, total, pct);

    httpd_resp_set_type(req, "application/json");
    return httpd_resp_sendstr(req, buf);
}

static esp_err_t ota_handler(httpd_req_t *req)
{
    char body[256] = {0};
    int received = 0;
    if (req->content_len > 0) {
        int want = req->content_len < (int)sizeof(body) - 1 ? req->content_len : (int)sizeof(body) - 1;
        while (received < want) {
            int r = httpd_req_recv(req, body + received, want - received);
            if (r <= 0) {
                if (r == HTTPD_SOCK_ERR_TIMEOUT) {
                    continue;
                }
                return ESP_FAIL;
            }
            received += r;
        }
    }
    /* обрезаем переводы строк */
    while (received > 0 && (body[received - 1] == '\n' || body[received - 1] == '\r' ||
                            body[received - 1] == ' ')) {
        body[--received] = '\0';
    }

    const char *url = received > 0 ? body : CONFIG_FOX_OTA_URL;

    ota_arg_t *a = calloc(1, sizeof(*a));
    if (!a) {
        return httpd_resp_send_500(req);
    }
    snprintf(a->url, sizeof(a->url), "%s", url);

    if (xTaskCreate(ota_task, "ota", 8192, a, 5, NULL) != pdPASS) {
        free(a);
        return httpd_resp_send_500(req);
    }

    char resp[320];
    snprintf(resp, sizeof(resp), "{\"status\":\"started\",\"url\":\"%s\"}\n", a->url);
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_status(req, "202 Accepted");
    return httpd_resp_sendstr(req, resp);
}

static httpd_handle_t start_http(void)
{
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.lru_purge_enable = true;

    httpd_handle_t srv = NULL;
    ESP_ERROR_CHECK(httpd_start(&srv, &cfg));

    httpd_uri_t version = {
        .uri = "/api/version",
        .method = HTTP_GET,
        .handler = version_handler,
    };
    httpd_uri_t ota = {
        .uri = "/api/ota",
        .method = HTTP_POST,
        .handler = ota_handler,
    };
    httpd_uri_t ota_status = {
        .uri = "/api/ota/status",
        .method = HTTP_GET,
        .handler = ota_status_handler,
    };
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &version));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &ota));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &ota_status));

    ESP_LOGI(TAG, "http: :80  GET /api/version  POST /api/ota  GET /api/ota/status");
    return srv;
}

/* ── индикация и проба Pi ──────────────────────────────────────────── */

/* старый плоский путь: nginx алиасит его на esp32s3/VERSION (совместимость 0.1.x) */
#define PI_PROBE_URL "http://10.42.0.1:8080/firmware/VERSION"
#define PI_PROBE_PERIOD_MS 30000
#define PI_PROBE_RETRY_MS 5000
#define PI_PROBE_FAIL_RECONNECT 6 /* ~30 с глухих проб → переподключить STA */
#define WIFI_RECONNECT_REBOOT 10  /* 10 реконнектов без успеха → ребут */
#define WIFI_RECOVER_WAIT_MS 15000

static int s_probe_fails = 0;
static int s_wifi_recovers = 0;

/* STA иногда остаётся associated, но unicast от Pi уже не принимает. */
static void wifi_recover(void)
{
    xEventGroupClearBits(s_wifi_events, WIFI_CONNECTED_BIT);
    led_set_wifi(false);
    ESP_LOGW(TAG, "wifi: recover reconnect %d/%d", s_wifi_recovers, WIFI_RECONNECT_REBOOT);
    if (esp_wifi_disconnect() != ESP_OK) {
        esp_wifi_connect();
    }
    xEventGroupWaitBits(s_wifi_events, WIFI_CONNECTED_BIT, pdFALSE, pdTRUE,
                        pdMS_TO_TICKS(WIFI_RECOVER_WAIT_MS));
}

/* Проба бека Pi: сначала ждём IP, далее 30 с в норме и 5 с при ошибке. */
static void pi_probe_task(void *arg)
{
    (void)arg;
    xEventGroupWaitBits(s_wifi_events, WIFI_CONNECTED_BIT, pdFALSE, pdTRUE, portMAX_DELAY);
    bool prev = false;
    while (1) {
        esp_http_client_config_t cfg = {
            .url = PI_PROBE_URL,
            .timeout_ms = 3000,
        };
        esp_http_client_handle_t cl = esp_http_client_init(&cfg);
        esp_err_t err = ESP_FAIL;
        int status = 0;
        if (cl) {
            err = esp_http_client_perform(cl);
            status = esp_http_client_get_status_code(cl);
            esp_http_client_cleanup(cl);
        }

        bool ok = (err == ESP_OK && status == 200);
        led_blue_flash(150);
        led_set_link(ok);
        if (ok != prev) {
            ESP_LOGI(TAG, "pi probe: %s (status %d)", ok ? "ok" : "fail", status);
            prev = ok;
        }

        if (ok) {
            s_probe_fails = 0;
            s_wifi_recovers = 0;
        } else if (!s_ota_active) {
            s_probe_fails++;
            ESP_LOGW(TAG, "pi probe fail %d/%d recover=%d",
                     s_probe_fails, PI_PROBE_FAIL_RECONNECT, s_wifi_recovers);
            if (s_probe_fails >= PI_PROBE_FAIL_RECONNECT) {
                s_probe_fails = 0;
                s_wifi_recovers++;
                if (s_wifi_recovers >= WIFI_RECONNECT_REBOOT) {
                    ESP_LOGE(TAG, "wifi: %d recovers failed, reboot", s_wifi_recovers);
                    vTaskDelay(pdMS_TO_TICKS(200));
                    esp_restart();
                }
                wifi_recover();
            }
        }

        vTaskDelay(pdMS_TO_TICKS(ok ? PI_PROBE_PERIOD_MS : PI_PROBE_RETRY_MS));
    }
}

/* ── main ──────────────────────────────────────────────────────────── */

static void confirm_boot(void)
{
    const esp_partition_t *running = esp_ota_get_running_partition();
    esp_ota_img_states_t state;
    if (running && esp_ota_get_state_partition(running, &state) == ESP_OK &&
        state == ESP_OTA_IMG_PENDING_VERIFY) {
        /* этот образ только что пришёл по OTA: подтверждаем, иначе откатимся */
        ESP_LOGI(TAG, "ota: confirming image on %s", running->label);
        esp_ota_mark_app_valid_cancel_rollback();
    }
}

void app_main(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    const esp_app_desc_t *app = esp_app_get_description();
    const esp_partition_t *running = esp_ota_get_running_partition();
    ESP_LOGI(TAG, "fox-rover %s on %s (idf %s)", app->version,
             running ? running->label : "?", app->idf_ver);

    led_init();
    drive_init();
    link_guard_init();

    wifi_start();
    start_http();
    xTaskCreate(pi_probe_task, "pi_probe", 4096, NULL, 4, NULL);
    udp_link_start();

    /* Подтверждаем образ сразу после того, как поднялись; при падении до этой точки
       загрузчик откатит предыдущий слот. */
    confirm_boot();

    EventGroupHandle_t ev = s_wifi_events;
    EventBits_t bits = xEventGroupWaitBits(ev, WIFI_CONNECTED_BIT, pdFALSE, pdTRUE,
                                           pdMS_TO_TICKS(30000));
    if (bits & WIFI_CONNECTED_BIT) {
        ESP_LOGI(TAG, "ready: %s", CONFIG_FOX_OTA_URL);
    } else {
        ESP_LOGW(TAG, "wifi: no ip in 30s, http still up on last address");
    }

    while (1) {
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}
