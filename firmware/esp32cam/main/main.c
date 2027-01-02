#include <stdio.h>
#include <stdbool.h>
#include <string.h>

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
#include "driver/gpio.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/task.h"
#include "lwip/inet.h"
#include "lwip/sockets.h"
#include "nvs_flash.h"
#include "sdkconfig.h"
#include "camera.h"

#define TAG "fox_cam"

#define WIFI_CONNECTED_BIT BIT0
#define LED_GPIO 4 /* LED-flash на плате ESP32-CAM (AI-Thinker) */

#define PI_PROBE_URL "http://10.42.0.1:8080/firmware/esp32cam/VERSION"
#define PI_PROBE_PERIOD_MS 30000
#define PI_PROBE_RETRY_MS 5000
#define PI_PROBE_FAIL_RECONNECT 6 /* ~30 с глухих проб → переподключить STA */
#define WIFI_RECONNECT_REBOOT 10  /* 10 реконнектов без успеха → ребут */
#define WIFI_RECOVER_WAIT_MS 15000
#define UDP_PORT 5000

static int s_probe_fails = 0;
static int s_wifi_recovers = 0;

static EventGroupHandle_t s_wifi_events;

/* ── LED (одиночный, поэтому паттерны) ─────────────────────────────── */

typedef enum {
    LED_OFF = 0,
    LED_HEARTBEAT, /* канал есть: короткая вспышка раз в 2 с */
    LED_ACTIVITY,  /* запрос к Pi: двойная вспышка */
    LED_UDP,       /* UDP-обмен: быстрые тройные вспышки */
    LED_ERROR,     /* нет сети/Pi: частое мигание */
} led_mode_t;

static volatile led_mode_t s_led_mode = LED_ERROR;
static volatile uint32_t s_led_activity_until = 0;
static volatile uint32_t s_led_udp_until = 0;
static volatile int s_client_on = 0;
static volatile int s_flash_on = 0;

static uint32_t now_ms(void)
{
    return (uint32_t)(esp_log_timestamp());
}

/* Камера после init может перехватить GPIO4. Возвращаем пин фонарику. */
static void led_gpio_setup(void)
{
    gpio_config_t io = {
        .pin_bit_mask = 1ULL << LED_GPIO,
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    gpio_config(&io);
    gpio_set_drive_capability(LED_GPIO, GPIO_DRIVE_CAP_3);
}

static bool led_want(uint32_t t)
{
    uint32_t phase = t % 2000;

    if (s_client_on) {
        /* клиент есть: GPIO только фонарик с пульта */
        return s_flash_on ? true : false;
    }
    if (t < s_led_udp_until) {
        return ((t % 150) < 70);
    }
    if (t < s_led_activity_until) {
        uint32_t k = t % 300;
        return (k < 60) || (k > 120 && k < 180);
    }
    switch (s_led_mode) {
    case LED_HEARTBEAT:
        return phase < 60;
    case LED_ERROR:
        return (t % 300) < 120;
    default:
        return false;
    }
}

static void led_apply(void)
{
    gpio_set_level(LED_GPIO, led_want(now_ms()) ? 1 : 0);
}

static void led_task(void *arg)
{
    (void)arg;
    while (1) {
        /* Каждый тик подтверждаем уровень: чужой init не должен залипать пин. */
        led_apply();
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

static void led_init(void)
{
    led_gpio_setup();
    gpio_set_level(LED_GPIO, 0);
    xTaskCreate(led_task, "led", 2048, NULL, 3, NULL);
}

static void led_set_link(bool up)
{
    s_led_mode = up ? LED_HEARTBEAT : LED_ERROR;
}

static void led_activity(void)
{
    s_led_activity_until = now_ms() + 400;
}

static void led_udp_pulse(uint32_t ms)
{
    s_led_udp_until = now_ms() + ms;
}

/* ── Wi-Fi ─────────────────────────────────────────────────────────── */

static void wifi_handler(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        ESP_LOGW(TAG, "wifi: disconnected, reconnecting");
        xEventGroupClearBits(s_wifi_events, WIFI_CONNECTED_BIT);
        esp_wifi_connect();
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *e = (ip_event_got_ip_t *)data;
        ESP_LOGI(TAG, "wifi: got ip " IPSTR, IP2STR(&e->ip_info.ip));
        xEventGroupSetBits(s_wifi_events, WIFI_CONNECTED_BIT);
    }
}

static void wifi_start(void)
{
    s_wifi_events = xEventGroupCreate();
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());

    esp_netif_t *netif = esp_netif_create_default_wifi_sta();
    esp_netif_set_hostname(netif, CONFIG_FOX_HOSTNAME);

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, wifi_handler, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, wifi_handler, NULL));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));

    wifi_config_t wc = {0};
    strncpy((char *)wc.sta.ssid, CONFIG_FOX_WIFI_SSID, sizeof(wc.sta.ssid) - 1);
    strncpy((char *)wc.sta.password, CONFIG_FOX_WIFI_PASSWORD, sizeof(wc.sta.password) - 1);
    wc.sta.threshold.authmode = WIFI_AUTH_WPA_PSK;

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wc));
    ESP_ERROR_CHECK(esp_wifi_start());
}

/* ── HTTP API ──────────────────────────────────────────────────────── */

static volatile int s_ota_active = 0;
static volatile int s_ota_read = 0;
static volatile int s_ota_total = -1;
static volatile int s_ota_phase = 0; /* 0 idle, 1 download, 2 rebooting */
static httpd_handle_t s_stream_httpd = NULL;

typedef struct {
    char url[256];
} ota_arg_t;

static void ota_task(void *arg)
{
    ota_arg_t *a = (ota_arg_t *)arg;
    s_ota_active = 1;
    s_ota_phase = 1;
    s_ota_read = 0;
    s_ota_total = -1;
    led_activity();
    ESP_LOGI(TAG, "ota: start %s", a->url);

    /* Стрим и OV2640 держат DMA. Запись flash на живой камере роняет плату. */
    if (s_stream_httpd) {
        httpd_stop(s_stream_httpd);
        s_stream_httpd = NULL;
    }
    cam_release();

    esp_http_client_config_t http = {
        .url = a->url,
        .timeout_ms = 15000,
        .keep_alive_enable = false,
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
    vTaskDelay(pdMS_TO_TICKS(500));
    free(a);
    esp_restart();
}

static esp_err_t version_handler(httpd_req_t *req)
{
    const esp_app_desc_t *app = esp_app_get_description();
    const esp_partition_t *running = esp_ota_get_running_partition();

    char buf[256];
    snprintf(buf, sizeof(buf),
             "{\"name\":\"%s\",\"version\":\"%s\",\"idf\":\"%s\",\"partition\":\"%s\","
             "\"chip\":\"%s\",\"ota_url\":\"%s\"}\n",
             app->project_name, app->version, app->idf_ver,
             running ? running->label : "?", CONFIG_IDF_TARGET, CONFIG_FOX_OTA_URL);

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
    int len = httpd_req_recv(req, body, sizeof(body) - 1);
    if (len <= 0) {
        httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "no url");
        return ESP_FAIL;
    }
    body[len] = '\0';

    if (s_ota_active) {
        httpd_resp_set_type(req, "application/json");
        return httpd_resp_sendstr(req, "{\"status\":\"busy\"}\n");
    }

    ota_arg_t *a = calloc(1, sizeof(*a));
    if (!a) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "oom");
        return ESP_FAIL;
    }
    snprintf(a->url, sizeof(a->url), "%s", body);

    if (xTaskCreate(ota_task, "ota", 8192, a, 5, NULL) != pdPASS) {
        free(a);
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "task");
        return ESP_FAIL;
    }

    httpd_resp_set_status(req, "202 Accepted");
    httpd_resp_set_type(req, "application/json");
    char buf[320];
    snprintf(buf, sizeof(buf), "{\"status\":\"started\",\"url\":\"%s\"}\n", a->url);
    return httpd_resp_sendstr(req, buf);
}

static bool parse_on_flag(const char *body, int *on)
{
    if (strstr(body, "\"on\":true") || strstr(body, "\"on\": true")) {
        *on = 1;
        return true;
    }
    if (strstr(body, "\"on\":false") || strstr(body, "\"on\": false")) {
        *on = 0;
        return true;
    }
    return false;
}

static esp_err_t led_get_handler(httpd_req_t *req)
{
    char buf[32];
    snprintf(buf, sizeof(buf), "{\"on\":%s}\n", s_flash_on ? "true" : "false");
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_sendstr(req, buf);
}

static esp_err_t led_post_handler(httpd_req_t *req)
{
    char body[64] = {0};
    int len = httpd_req_recv(req, body, sizeof(body) - 1);
    int on = 0;
    if (len <= 0 || !parse_on_flag(body, &on)) {
        httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "need {\"on\":bool}");
        return ESP_FAIL;
    }
    s_flash_on = on;
    led_gpio_setup();
    led_apply();
    return led_get_handler(req);
}

static esp_err_t led_toggle_handler(httpd_req_t *req)
{
    s_flash_on = s_flash_on ? 0 : 1;
    led_gpio_setup();
    led_apply();
    return led_get_handler(req);
}

static esp_err_t client_handler(httpd_req_t *req)
{
    char body[64] = {0};
    int len = httpd_req_recv(req, body, sizeof(body) - 1);
    int on = 0;
    if (len <= 0 || !parse_on_flag(body, &on)) {
        httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "need {\"on\":bool}");
        return ESP_FAIL;
    }
    /* Повторный {"on":true} не должен гасить уже включённый фонарик. */
    if (on && !s_client_on) {
        s_flash_on = 0;
    }
    s_client_on = on;
    led_gpio_setup();
    led_apply();
    httpd_resp_set_type(req, "application/json");
    char buf[48];
    snprintf(buf, sizeof(buf), "{\"ok\":true,\"on\":%s}\n", on ? "true" : "false");
    return httpd_resp_sendstr(req, buf);
}

static httpd_handle_t start_http(void)
{
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.lru_purge_enable = true;
    cfg.max_uri_handlers = 12;
    httpd_handle_t srv = NULL;
    esp_err_t err = httpd_start(&srv, &cfg);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "http: :80 start failed: %s", esp_err_to_name(err));
        return NULL;
    }

    httpd_uri_t version = {.uri = "/api/version", .method = HTTP_GET, .handler = version_handler};
    httpd_uri_t ota = {.uri = "/api/ota", .method = HTTP_POST, .handler = ota_handler};
    httpd_uri_t ota_status = {.uri = "/api/ota/status", .method = HTTP_GET, .handler = ota_status_handler};
    httpd_uri_t photo = {.uri = "/photo", .method = HTTP_GET, .handler = cam_photo_handler};
    httpd_uri_t led_get = {.uri = "/led", .method = HTTP_GET, .handler = led_get_handler};
    httpd_uri_t led_post = {.uri = "/led", .method = HTTP_POST, .handler = led_post_handler};
    httpd_uri_t led_toggle = {.uri = "/led/toggle", .method = HTTP_POST, .handler = led_toggle_handler};
    httpd_uri_t client = {.uri = "/api/client", .method = HTTP_POST, .handler = client_handler};
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &version));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &ota));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &ota_status));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &photo));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &led_get));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &led_post));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &led_toggle));
    ESP_ERROR_CHECK(httpd_register_uri_handler(srv, &client));

    ESP_LOGI(TAG, "http: :80 version/ota/photo/led/client");
    return srv;
}

static void start_stream(void)
{
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.server_port = 81;
    cfg.ctrl_port = 32769;
    cfg.lru_purge_enable = true;
    cfg.task_priority = 3; /* ниже управляющего :80 (5), чтобы LED/фото не голодали */
    httpd_handle_t srv = NULL;
    esp_err_t err = httpd_start(&srv, &cfg);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "http: :81 start failed: %s", esp_err_to_name(err));
        return;
    }
    s_stream_httpd = srv;
    httpd_uri_t stream = {.uri = "/", .method = HTTP_GET, .handler = cam_stream_handler};
    err = httpd_register_uri_handler(srv, &stream);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "http: :81 register failed: %s", esp_err_to_name(err));
        return;
    }
    ESP_LOGI(TAG, "http: :81 MJPEG /");
}

/* Камера на отдельной задаче: init OV2640 не должен рвать boot и откат OTA. */
static void cam_boot_task(void *arg)
{
    (void)arg;
    fox_cam_init();
    /* OV2640/LEDC могли сбить GPIO4 — снова отдаём его вспышке. */
    led_gpio_setup();
    led_apply();
    start_stream();
    vTaskDelete(NULL);
}

/* ── индикация и проба Pi ──────────────────────────────────────────── */

/* STA может остаться associated, но unicast от Pi уже не принимать. */
static void wifi_recover(void)
{
    xEventGroupClearBits(s_wifi_events, WIFI_CONNECTED_BIT);
    ESP_LOGW(TAG, "wifi: recover reconnect %d/%d", s_wifi_recovers, WIFI_RECONNECT_REBOOT);
    if (esp_wifi_disconnect() != ESP_OK) {
        esp_wifi_connect();
    }
    xEventGroupWaitBits(s_wifi_events, WIFI_CONNECTED_BIT, pdFALSE, pdTRUE,
                        pdMS_TO_TICKS(WIFI_RECOVER_WAIT_MS));
}

static void pi_probe_task(void *arg)
{
    (void)arg;
    xEventGroupWaitBits(s_wifi_events, WIFI_CONNECTED_BIT, pdFALSE, pdTRUE, portMAX_DELAY);
    bool prev = false;
    while (1) {
        /* Кадры считаем только пока Pi держит :81. Обрыв send — обычный стоп стрима. */
        if (!s_ota_active && cam_streaming() && cam_frame_fails() >= CAM_FRAME_FAIL_REBOOT) {
            ESP_LOGE(TAG, "camera: %d frame fails, reboot", cam_frame_fails());
            vTaskDelay(pdMS_TO_TICKS(200));
            esp_restart();
        }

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
        led_activity();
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

static void udp_task(void *arg)
{
    (void)arg;
    int sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) {
        ESP_LOGE(TAG, "udp: socket failed");
        vTaskDelete(NULL);
        return;
    }

    struct sockaddr_in addr = {
        .sin_family = AF_INET,
        .sin_port = htons(UDP_PORT),
        .sin_addr.s_addr = htonl(INADDR_ANY),
    };
    if (bind(sock, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
        ESP_LOGE(TAG, "udp: bind failed");
        close(sock);
        vTaskDelete(NULL);
        return;
    }
    ESP_LOGI(TAG, "udp: listening on :%d", UDP_PORT);

    char buf[128];
    while (1) {
        struct sockaddr_in from;
        socklen_t flen = sizeof(from);
        int n = recvfrom(sock, buf, sizeof(buf) - 1, 0, (struct sockaddr *)&from, &flen);
        if (n > 0) {
            buf[n] = '\0';
            led_udp_pulse(600);
            ESP_LOGI(TAG, "udp: got %d bytes from %s", n, inet_ntoa(from.sin_addr));
            sendto(sock, "pong", 4, 0, (struct sockaddr *)&from, flen);
        }
    }
}

/* ── main ──────────────────────────────────────────────────────────── */

void app_main(void)
{
    ESP_LOGI(TAG, "booting fox_rover_cam");

    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    const esp_app_desc_t *app = esp_app_get_description();
    const esp_partition_t *running = esp_ota_get_running_partition();
    ESP_LOGI(TAG, "fox_rover_cam %s on %s (idf %s)", app->version,
             running ? running->label : "?", app->idf_ver);

    led_init();
    wifi_start();
    start_http();
    xTaskCreate(cam_boot_task, "cam_boot", 8192, NULL, 5, NULL);
    xTaskCreate(pi_probe_task, "pi_probe", 4096, NULL, 4, NULL);
    xTaskCreate(udp_task, "udp", 4096, NULL, 4, NULL);

    /* Подтверждаем образ после подъёма: при падении раньше загрузчик откатит слот. */
    esp_ota_img_states_t st = ESP_OTA_IMG_UNDEFINED;
    if (running && esp_ota_get_state_partition(running, &st) == ESP_OK
        && st == ESP_OTA_IMG_PENDING_VERIFY) {
        ESP_LOGI(TAG, "boot: confirming new image");
        esp_ota_mark_app_valid_cancel_rollback();
    }
}
