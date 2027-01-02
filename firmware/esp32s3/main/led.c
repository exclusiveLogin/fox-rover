#include "led.h"

#include <string.h>

#include "driver/rmt_encoder.h"
#include "driver/rmt_tx.h"
#include "esp_log.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define LED_GPIO 48
#define LED_RES_HZ 10000000 /* 10 МГц → 0.1 мкс на тик */
#define LED_TICK_MS 60
#define LED_UDP_YELLOW 128 /* 50% яркости жёлтого канала на UDP-событие */

static const char *TAG = "led";

static rmt_channel_handle_t s_chan;
static rmt_encoder_handle_t s_enc;

static volatile bool s_wifi = false;
static volatile bool s_link = false;
static volatile bool s_client = false;
static volatile uint32_t s_blue_until = 0;
static volatile uint32_t s_udp_until = 0;

static uint32_t now_ms(void)
{
    return (uint32_t)(xTaskGetTickCount() * portTICK_PERIOD_MS);
}

static uint8_t add_sat(uint8_t base, uint8_t add)
{
    uint16_t sum = (uint16_t)base + add;
    return sum > 255 ? 255 : (uint8_t)sum;
}

static void ws2812_write(uint8_t r, uint8_t g, uint8_t b)
{
    uint8_t grb[3] = {g, r, b};

    rmt_transmit_config_t tx = {.loop_count = 0};
    rmt_transmit(s_chan, s_enc, grb, sizeof(grb), &tx);
    rmt_tx_wait_all_done(s_chan, 100);
    /* reset-пауза WS2812: линия должна постоять в нуле >50 мкс */
    esp_rom_delay_us(80);
}

static void led_task(void *arg)
{
    (void)arg;
    uint8_t lr = 0, lg = 0, lb = 0;
    bool last_link = false;

    while (1) {
        uint32_t t = now_ms();
        uint8_t r = 0, g = 0, b = 0;

        if (t < s_blue_until) {
            /* синяя вспышка с затуханием за последние 60 мс */
            uint32_t left = s_blue_until - t;
            uint8_t k = left > 60 ? 255 : (uint8_t)(left * 255 / 60);
            r = 0;
            g = 24;
            b = k;
        } else if (s_wifi && s_link && s_client) {
            /* клиент на Pi: зелёный слабо горит */
            r = 0;
            g = 30;
            b = 6;
        } else if (s_wifi && s_link) {
            /* линк с Pi есть, клиента нет: синий */
            r = 0;
            g = 8;
            b = 36;
        } else {
            /* нет Wi-Fi / нет линка с Pi: красный пульс */
            uint32_t ph = (t / 40) % 150;
            uint8_t k = ph < 75 ? (uint8_t)ph : (uint8_t)(150 - ph);
            r = (uint8_t)(k * 2);
            g = 0;
            b = 0;
        }

        /* UDP-пакет: жёлтый канал поверх базы FSM, диод RGB */
        if (t < s_udp_until) {
            r = add_sat(r, LED_UDP_YELLOW);
            g = add_sat(g, LED_UDP_YELLOW);
        }

        if (r != lr || g != lg || b != lb) {
            ws2812_write(r, g, b);
            lr = r;
            lg = g;
            lb = b;
        }

        if (s_link != last_link) {
            last_link = s_link;
            ESP_LOGI(TAG, "link to pi: %s", s_link ? "up" : "down");
        }

        vTaskDelay(pdMS_TO_TICKS(LED_TICK_MS));
    }
}

void led_init(void)
{
    rmt_tx_channel_config_t ch = {
        .gpio_num = LED_GPIO,
        .clk_src = RMT_CLK_SRC_DEFAULT,
        .resolution_hz = LED_RES_HZ,
        .mem_block_symbols = 48,
        .trans_queue_depth = 4,
    };
    esp_err_t err = rmt_new_tx_channel(&ch, &s_chan);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "rmt channel: %s", esp_err_to_name(err));
        return;
    }

    rmt_bytes_encoder_config_t bc = {
        .bit0 = {.level0 = 1, .duration0 = 4, .level1 = 0, .duration1 = 9},
        .bit1 = {.level0 = 1, .duration0 = 8, .level1 = 0, .duration1 = 5},
        .flags.msb_first = 1,
    };
    err = rmt_new_bytes_encoder(&bc, &s_enc);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "rmt encoder: %s", esp_err_to_name(err));
        return;
    }

    ESP_ERROR_CHECK(rmt_enable(s_chan));
    xTaskCreate(led_task, "led", 3072, NULL, 3, NULL);
    ESP_LOGI(TAG, "ws2812 on gpio%d ready", LED_GPIO);
}

void led_set_wifi(bool up)
{
    s_wifi = up;
}

void led_set_link(bool up)
{
    s_link = up;
}

void led_set_client(bool on)
{
    s_client = on;
}

void led_blue_flash(uint32_t ms)
{
    uint32_t until = now_ms() + ms;
    if ((int32_t)(until - s_blue_until) > 0) {
        s_blue_until = until;
    }
}

void led_udp_pulse(uint32_t ms)
{
    s_udp_until = now_ms() + ms;
}
