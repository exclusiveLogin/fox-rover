#pragma once

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/** GPIO 1/2 EN + 4–7 PWM, три режима моста. Канон: docs/hardware/README.md, ADR 0008. */
void drive_init(void);

/** left/right −1000…+1000; на нуле действует stop_mode: 0 выбег, 1 ручник. */
void drive_apply(int16_t left, int16_t right, uint8_t stop_mode);

int16_t drive_left(void);
int16_t drive_right(void);
uint8_t drive_stop_mode(void);
uint8_t drive_active(void);

#ifdef __cplusplus
}
#endif
