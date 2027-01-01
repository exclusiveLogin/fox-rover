#include "proto.h"

#include <string.h>

static uint16_t rd_u16(const uint8_t *p)
{
    return (uint16_t)p[0] | ((uint16_t)p[1] << 8);
}

static void wr_u16(uint8_t *p, uint16_t v)
{
    p[0] = (uint8_t)(v & 0xff);
    p[1] = (uint8_t)(v >> 8);
}

bool fx_decode(const uint8_t *buf, size_t n, fx_frame_t *out)
{
    if (!buf || !out || n < FX_HEADER_LEN || n > FX_MAX_DGRAM) {
        return false;
    }
    if (buf[0] != FX_MAGIC0 || buf[1] != FX_MAGIC1 || buf[2] != FX_VER) {
        return false;
    }
    uint16_t len = rd_u16(buf + 6);
    if ((size_t)FX_HEADER_LEN + len != n) {
        return false;
    }
    out->ver = buf[2];
    out->type = buf[3];
    out->seq = rd_u16(buf + 4);
    out->len = len;
    out->payload = buf + FX_HEADER_LEN;
    return true;
}

size_t fx_encode(uint8_t *out, size_t cap, uint8_t type, uint16_t seq,
                 const uint8_t *payload, uint16_t len)
{
    size_t n = (size_t)FX_HEADER_LEN + len;
    if (!out || n > cap || n > FX_MAX_DGRAM) {
        return 0;
    }
    out[0] = FX_MAGIC0;
    out[1] = FX_MAGIC1;
    out[2] = FX_VER;
    out[3] = type;
    wr_u16(out + 4, seq);
    wr_u16(out + 6, len);
    if (len && payload) {
        memcpy(out + FX_HEADER_LEN, payload, len);
    }
    return n;
}
