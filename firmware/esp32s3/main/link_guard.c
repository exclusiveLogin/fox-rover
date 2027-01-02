#include "link_guard.h"

#include "drive.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led.h"

static const char *TAG = "link_guard";

#define SILENCE_MS 500
#define BRAKE_MS 2000

static volatile uint32_t s_last_ms = 0;
static volatile bool s_trip = false;
static volatile bool s_estop = false;
static volatile bool s_silence_applied = false;

static uint32_t now_ms(void)
{
    return (uint32_t)(xTaskGetTickCount() * portTICK_PERIOD_MS);
}

void link_guard_feed(void)
{
    s_last_ms = now_ms();
    s_trip = false;
    s_silence_applied = false;
    led_set_client(true);
}

void link_guard_estop(void)
{
    s_estop = true;
    drive_apply(0, 0, 1);
    ESP_LOGW(TAG, "estop → ручник");
}

void link_guard_on_drive(int16_t left, int16_t right)
{
    link_guard_feed();
    if (s_estop && (left != 0 || right != 0)) {
        s_estop = false;
        ESP_LOGI(TAG, "estop снят ходом");
    }
}

bool link_guard_trip(void)
{
    return s_trip;
}

bool link_guard_estopped(void)
{
    return s_estop;
}

bool link_guard_allows_motion(void)
{
    return !s_estop && !s_trip;
}

static void guard_task(void *arg)
{
    (void)arg;
    while (1) {
        uint32_t age = now_ms() - s_last_ms;
        if (age >= SILENCE_MS) {
            if (!s_silence_applied) {
                s_trip = true;
                s_silence_applied = true;
                led_set_client(false);
                drive_apply(0, 0, drive_stop_mode());
                ESP_LOGW(TAG, "silence %u ms → стики 0 trip", (unsigned)age);
            }
            if (age >= BRAKE_MS && drive_stop_mode() == 0) {
                drive_apply(0, 0, 1);
                ESP_LOGW(TAG, "silence %u ms → ручник", (unsigned)age);
            }
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

void link_guard_init(void)
{
    s_last_ms = now_ms();
    s_trip = false;
    s_estop = false;
    s_silence_applied = false;
    xTaskCreate(guard_task, "link_guard", 3072, NULL, 5, NULL);
    ESP_LOGI(TAG, "armed 500/2000 ms");
}
