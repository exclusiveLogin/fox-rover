#pragma once

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/** Таймеры с boot: 500 мс тишины → стики 0; 2000 мс → ручник если выбег. */
void link_guard_init(void);
void link_guard_feed(void);
void link_guard_estop(void);
/** Новый DRIVE с ходом снимает estop, если линк снова сыт. */
void link_guard_on_drive(int16_t left, int16_t right);
bool link_guard_trip(void);
bool link_guard_estopped(void);
bool link_guard_allows_motion(void);

#ifdef __cplusplus
}
#endif
