/**
 * Привод гусениц: общая схема для L298N и будущего IBT-2.
 * GPIO 1/2 — EN стороны, только 0/1.
 * GPIO 4–7 — два PWM на сторону, взаимоисключающие.
 * Канон: docs/hardware/README.md, ADR 0008.
 */

#include "drive.h"

#include "driver/gpio.h"
#include "driver/ledc.h"
#include "esp_log.h"

static const char *TAG = "drive";

#define PIN_EN_L 1
#define PIN_EN_R 2
#define PIN_PWM_FL 4
#define PIN_PWM_FR 5
#define PIN_PWM_RR 6
#define PIN_PWM_RL 7

#define LEDC_MODE LEDC_LOW_SPEED_MODE
#define LEDC_TIMER LEDC_TIMER_0
#define LEDC_DUTY_RES LEDC_TIMER_10_BIT
#define LEDC_FREQ_HZ 20000
#define DUTY_MAX 1023

static volatile int16_t s_left = 0;
static volatile int16_t s_right = 0;
static volatile uint8_t s_stop = 0;
static volatile uint8_t s_active = 0;

static int16_t clamp_cmd(int16_t v)
{
    if (v > 1000) {
        return 1000;
    }
    if (v < -1000) {
        return -1000;
    }
    return v;
}

static uint32_t duty_of(int16_t v)
{
    int mag = v < 0 ? -v : v;
    return (uint32_t)((mag * DUTY_MAX) / 1000);
}

static void set_pwm(ledc_channel_t ch, uint32_t duty)
{
    ledc_set_duty(LEDC_MODE, ch, duty);
    ledc_update_duty(LEDC_MODE, ch);
}

static void ledc_attach(ledc_channel_t ch, int gpio)
{
    ledc_channel_config_t cfg = {
        .gpio_num = gpio,
        .speed_mode = LEDC_MODE,
        .channel = ch,
        .timer_sel = LEDC_TIMER,
        .duty = 0,
        .hpoint = 0,
    };
    ESP_ERROR_CHECK(ledc_channel_config(&cfg));
}

/**
 * Одна сторона.
 * Ход: EN=1, один PWM крутит скважность, второй 0.
 * Ноль + ручник: EN=1, оба PWM 0.
 * Ноль + выбег: EN=0, оба PWM 0.
 */
static void side_apply(int en_pin, ledc_channel_t ch_fwd, ledc_channel_t ch_rev,
                       int16_t cmd, uint8_t stop_mode)
{
    if (cmd > 0) {
        set_pwm(ch_fwd, duty_of(cmd));
        set_pwm(ch_rev, 0);
        gpio_set_level(en_pin, 1);
        return;
    }
    if (cmd < 0) {
        set_pwm(ch_fwd, 0);
        set_pwm(ch_rev, duty_of(cmd));
        gpio_set_level(en_pin, 1);
        return;
    }

    set_pwm(ch_fwd, 0);
    set_pwm(ch_rev, 0);
    gpio_set_level(en_pin, stop_mode ? 1 : 0);
}

void drive_init(void)
{
    gpio_config_t io = {
        .pin_bit_mask = (1ULL << PIN_EN_L) | (1ULL << PIN_EN_R),
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    gpio_config(&io);
    gpio_set_level(PIN_EN_L, 0);
    gpio_set_level(PIN_EN_R, 0);

    ledc_timer_config_t timer = {
        .speed_mode = LEDC_MODE,
        .duty_resolution = LEDC_DUTY_RES,
        .timer_num = LEDC_TIMER,
        .freq_hz = LEDC_FREQ_HZ,
        .clk_cfg = LEDC_AUTO_CLK,
    };
    ESP_ERROR_CHECK(ledc_timer_config(&timer));

    ledc_attach(LEDC_CHANNEL_0, PIN_PWM_FL);
    ledc_attach(LEDC_CHANNEL_1, PIN_PWM_RL);
    ledc_attach(LEDC_CHANNEL_2, PIN_PWM_FR);
    ledc_attach(LEDC_CHANNEL_3, PIN_PWM_RR);

    drive_apply(0, 0, 0);
    ESP_LOGI(TAG, "drive gpio en=1/2 pwm=4/5/6/7");
}

void drive_apply(int16_t left, int16_t right, uint8_t stop_mode)
{
    left = clamp_cmd(left);
    right = clamp_cmd(right);
    s_stop = stop_mode ? 1 : 0;
    s_active = ((left != 0) || (right != 0)) ? 1 : 0;
    s_left = left;
    s_right = right;

    side_apply(PIN_EN_L, LEDC_CHANNEL_0, LEDC_CHANNEL_1, left, s_stop);
    side_apply(PIN_EN_R, LEDC_CHANNEL_2, LEDC_CHANNEL_3, right, s_stop);
}

int16_t drive_left(void)
{
    return s_left;
}

int16_t drive_right(void)
{
    return s_right;
}

uint8_t drive_stop_mode(void)
{
    return s_stop;
}

uint8_t drive_active(void)
{
    return s_active;
}
