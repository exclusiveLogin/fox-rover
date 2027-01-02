#include "udp_link.h"

#include <stdio.h>
#include <string.h>
#include <unistd.h>

#include "esp_app_desc.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/inet.h"
#include "lwip/sockets.h"

#include "drive.h"
#include "led.h"
#include "link_guard.h"
#include "proto.h"

static const char *TAG = "udp_link";

static uint16_t s_seq = 1;
static uint16_t s_boot_id = 0;
static uint16_t s_rx_err = 0;
static uint32_t s_last_cmd_ms = 0;
static int s_telem_sock = -1;
static struct sockaddr_in s_pi_telem;

static uint32_t now_ms(void)
{
    return (uint32_t)(xTaskGetTickCount() * portTICK_PERIOD_MS);
}

static void wr_i16(uint8_t *p, int16_t v)
{
    p[0] = (uint8_t)(v & 0xff);
    p[1] = (uint8_t)((v >> 8) & 0xff);
}

static int16_t rd_i16(const uint8_t *p)
{
    return (int16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static void wr_u16(uint8_t *p, uint16_t v)
{
    p[0] = (uint8_t)(v & 0xff);
    p[1] = (uint8_t)(v >> 8);
}

static int8_t read_rssi(void)
{
    wifi_ap_record_t ap;
    if (esp_wifi_sta_get_ap_info(&ap) == ESP_OK) {
        return ap.rssi;
    }
    return 0;
}

static void send_frame(uint8_t type, const uint8_t *payload, uint16_t len)
{
    if (s_telem_sock < 0) {
        return;
    }
    uint8_t buf[FX_MAX_DGRAM];
    size_t n = fx_encode(buf, sizeof(buf), type, s_seq++, payload, len);
    if (!n) {
        return;
    }
    sendto(s_telem_sock, buf, n, 0, (struct sockaddr *)&s_pi_telem, sizeof(s_pi_telem));
}

static void send_hello(void)
{
    const esp_app_desc_t *app = esp_app_get_description();
    unsigned maj = 0, min = 0, pat = 0;
    if (app) {
        sscanf(app->version, "%u.%u.%u", &maj, &min, &pat);
    }
    uint8_t p[8] = {0};
    p[0] = FX_VER;
    p[1] = (uint8_t)maj;
    p[2] = (uint8_t)min;
    p[3] = (uint8_t)pat;
    p[4] = 1; /* L298N */
    wr_u16(p + 6, s_boot_id);
    send_frame(FX_HELLO, p, sizeof(p));
    ESP_LOGI(TAG, "HELLO fw=%u.%u.%u boot=%u", maj, min, pat, s_boot_id);
}

static void send_telem(void)
{
    uint8_t p[16] = {0};
    wr_i16(p + 0, drive_left());
    wr_i16(p + 2, drive_right());
    p[4] = drive_stop_mode();
    p[5] = (link_guard_trip() ? 0x01 : 0) | (link_guard_estopped() ? 0x02 : 0) |
           (drive_active() ? 0x04 : 0);
    p[6] = (uint8_t)read_rssi();
    uint16_t heap_kb = (uint16_t)(esp_get_free_heap_size() / 1024);
    wr_u16(p + 8, heap_kb);
    uint32_t age = s_last_cmd_ms ? (now_ms() - s_last_cmd_ms) : 0xffff;
    if (age > 0xffff) {
        age = 0xffff;
    }
    wr_u16(p + 10, (uint16_t)age);
    wr_u16(p + 12, s_rx_err);
    send_frame(FX_TELEM, p, sizeof(p));
}

static void cmd_task(void *arg)
{
    (void)arg;
    int sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) {
        ESP_LOGE(TAG, "cmd socket failed");
        vTaskDelete(NULL);
        return;
    }
    struct sockaddr_in addr = {
        .sin_family = AF_INET,
        .sin_port = htons(FX_UDP_CMD_PORT),
        .sin_addr.s_addr = htonl(INADDR_ANY),
    };
    if (bind(sock, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
        ESP_LOGE(TAG, "cmd bind :%d failed", FX_UDP_CMD_PORT);
        close(sock);
        vTaskDelete(NULL);
        return;
    }
    ESP_LOGI(TAG, "cmd listen :%d", FX_UDP_CMD_PORT);

    uint8_t buf[FX_MAX_DGRAM + 8];
    while (1) {
        struct sockaddr_in from;
        socklen_t flen = sizeof(from);
        int n = recvfrom(sock, buf, sizeof(buf), 0, (struct sockaddr *)&from, &flen);
        if (n <= 0) {
            continue;
        }
        fx_frame_t fr;
        if (!fx_decode(buf, (size_t)n, &fr)) {
            s_rx_err++;
            continue;
        }
        led_udp_pulse(600);
        s_last_cmd_ms = now_ms();
        if (fr.type == FX_DRIVE && fr.len >= 6) {
            int16_t left = rd_i16(fr.payload);
            int16_t right = rd_i16(fr.payload + 2);
            link_guard_on_drive(left, right);
            if (!link_guard_allows_motion()) {
                drive_apply(0, 0, fr.payload[4]);
            } else {
                drive_apply(left, right, fr.payload[4]);
            }
            if (fr.payload[5] & 0x01) {
                led_set_client(true);
            }
        } else if (fr.type == FX_KEEPALIVE) {
            link_guard_feed();
        } else if (fr.type == FX_ESTOP) {
            link_guard_feed();
            link_guard_estop();
        } else {
            s_rx_err++;
        }
    }
}

static void telem_task(void *arg)
{
    (void)arg;
    s_telem_sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (s_telem_sock < 0) {
        ESP_LOGE(TAG, "telem socket failed");
        vTaskDelete(NULL);
        return;
    }
    memset(&s_pi_telem, 0, sizeof(s_pi_telem));
    s_pi_telem.sin_family = AF_INET;
    s_pi_telem.sin_port = htons(FX_UDP_TELEM_PORT);
    inet_aton(FX_PI_AP_IP, &s_pi_telem.sin_addr);

    send_hello();
    uint32_t last_hello = now_ms();
    while (1) {
        send_telem();
        uint32_t t = now_ms();
        if (t - last_hello >= 2000) {
            send_hello();
            last_hello = t;
        }
        vTaskDelay(pdMS_TO_TICKS(50)); /* 20 Гц */
    }
}

void udp_link_start(void)
{
    s_boot_id = (uint16_t)(esp_random() & 0xffff);
    if (s_boot_id == 0) {
        s_boot_id = 1;
    }
    led_set_client(false);
    xTaskCreate(cmd_task, "udp_cmd", 4096, NULL, 4, NULL);
    xTaskCreate(telem_task, "udp_telem", 4096, NULL, 4, NULL);
}
