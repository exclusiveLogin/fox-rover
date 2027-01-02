#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/** UDP ver=1: слушать 42001, слать HELLO/TELEM на Pi :42002. */
void udp_link_start(void);

#ifdef __cplusplus
}
#endif
