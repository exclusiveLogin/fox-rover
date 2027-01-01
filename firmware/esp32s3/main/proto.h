#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FX_MAGIC0 0x46
#define FX_MAGIC1 0x58
#define FX_VER 1
#define FX_HEADER_LEN 8
#define FX_MAX_DGRAM 64

#define FX_DRIVE 0x01
#define FX_KEEPALIVE 0x02
#define FX_ESTOP 0x03
#define FX_TELEM 0x81
#define FX_HELLO 0x82

#define FX_UDP_CMD_PORT 42001
#define FX_UDP_TELEM_PORT 42002
#define FX_PI_AP_IP "10.42.0.1"

typedef struct {
    uint8_t ver;
    uint8_t type;
    uint16_t seq;
    uint16_t len;
    const uint8_t *payload;
} fx_frame_t;

bool fx_decode(const uint8_t *buf, size_t n, fx_frame_t *out);
size_t fx_encode(uint8_t *out, size_t cap, uint8_t type, uint16_t seq,
                 const uint8_t *payload, uint16_t len);

#ifdef __cplusplus
}
#endif
