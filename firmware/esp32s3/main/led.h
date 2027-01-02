#pragma once

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/** Инициализация WS2812 (RGB LED на GPIO48) и задачи индикации. */
void led_init(void);

/** Wi-Fi поднят/упал (влияет на зелёный/красный). */
void led_set_wifi(bool up);

/** Есть связь с Pi (успешный запрос к беку). */
void led_set_link(bool up);

/** Операторский клиент на Pi жив (keepalive / флаг DRIVE). */
void led_set_client(bool on);

/** Короткая синяя вспышка: запрос к беку Pi. */
void led_blue_flash(uint32_t ms);

/** Жёлтый канал 50% поверх базы FSM: был валидный UDP-кадр. */
void led_udp_pulse(uint32_t ms);

#ifdef __cplusplus
}
#endif
