#include "drive.h"

#include "driver/gpio.h"
#include "driver/ledc.h"
#include "esp_log.h"

static const char *TAG = "drive";

#define PIN_PWM_L 1
#define PIN_PWM_R 2
#define PIN_DIR_FL 4
#define PIN_DIR_FR 5
#define PIN_DIR_RR 6
#define PIN_DIR_RL 7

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

/** Одна сторона: пара DIR взаимоисключающая на ходе. */
static void side_dir(int pin_a, int pin_b, int16_t cmd)
{
    if (cmd > 0) {
        gpio_set_level(pin_a, 1);
        gpio_set_level(pin_b, 0);
    } else if (cmd < 0) {
        gpio_set_level(pin_a, 0);
        gpio_set_level(pin_b, 1);
    } else {
        gpio_set_level(pin_a, 0);
        gpio_set_level(pin_b, 0);
    }
}

void drive_init(void)
{
    gpio_config_t io = {
        .pin_bit_mask = (1ULL << PIN_DIR_FL) | (1ULL << PIN_DIR_FR) |
                        (1ULL << PIN_DIR_RR) | (1ULL << PIN_DIR_RL),
        .mode = GPIO_MODE_OUTPUT,
        .pull_up_en = GPIO_PULLUP_DISABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type = GPIO_INTR_DISABLE,
    };
    gpio_config(&io);

    ledc_timer_config_t timer = {
        .speed_mode = LEDC_MODE,
        .duty_resolution = LEDC_DUTY_RES,
        .timer_num = LEDC_TIMER,
        .freq_hz = LEDC_FREQ_HZ,
        .clk_cfg = LEDC_AUTO_CLK,
    };
    ESP_ERROR_CHECK(ledc_timer_config(&timer));

    ledc_channel_config_t ch_l = {
        .gpio_num = PIN_PWM_L,
        .speed_mode = LEDC_MODE,
        .channel = LEDC_CHANNEL_0,
        .timer_sel = LEDC_TIMER,
        .duty = 0,
        .hpoint = 0,
    };
    ledc_channel_config_t ch_r = ch_l;
    ch_r.gpio_num = PIN_PWM_R;
    ch_r.channel = LEDC_CHANNEL_1;
    ESP_ERROR_CHECK(ledc_channel_config(&ch_l));
    ESP_ERROR_CHECK(ledc_channel_config(&ch_r));

    drive_apply(0, 0, 0);
    ESP_LOGI(TAG, "L298N gpio pwm=1/2 dir=4/5/6/7");
}

void drive_apply(int16_t left, int16_t right, uint8_t stop_mode)
{
    left = clamp_cmd(left);
    right = clamp_cmd(right);
    s_stop = stop_mode ? 1 : 0;

    int moving = (left != 0) || (right != 0);
    s_active = moving ? 1 : 0;
    s_left = left;
    s_right = right;

    if (moving) {
        side_dir(PIN_DIR_FL, PIN_DIR_RL, left);
        side_dir(PIN_DIR_FR, PIN_DIR_RR, right);
        set_pwm(LEDC_CHANNEL_0, duty_of(left));
        set_pwm(LEDC_CHANNEL_1, duty_of(right));
        return;
    }

    /* нули: выбег EN=0, ручник EN=1 и оба IN=0 */
    side_dir(PIN_DIR_FL, PIN_DIR_RL, 0);
    side_dir(PIN_DIR_FR, PIN_DIR_RR, 0);
    if (s_stop) {
        set_pwm(LEDC_CHANNEL_0, DUTY_MAX);
        set_pwm(LEDC_CHANNEL_1, DUTY_MAX);
    } else {
        set_pwm(LEDC_CHANNEL_0, 0);
        set_pwm(LEDC_CHANNEL_1, 0);
    }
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
