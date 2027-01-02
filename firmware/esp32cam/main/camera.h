#pragma once

#include "esp_err.h"
#include "esp_http_server.h"
#include <stdbool.h>

/** OV2640 AI-Thinker: init, JPEG VGA. false — камеры нет, HTTP жив. */
bool fox_cam_init(void);
bool cam_ready(void);
/** Остановить OV2640 перед OTA: иначе запись flash рвёт DMA камеры. */
void cam_release(void);
/** Стрим :81 сейчас отдаёт кадры Pi. Без зрителя кадров нет — это норма. */
bool cam_streaming(void);
/** Подряд неудачных esp_camera_fb_get во время стрима. */
int cam_frame_fails(void);
#define CAM_FRAME_FAIL_REBOOT 20

esp_err_t cam_photo_handler(httpd_req_t *req);
esp_err_t cam_stream_handler(httpd_req_t *req);
