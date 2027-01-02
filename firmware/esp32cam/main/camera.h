#pragma once

#include "esp_err.h"
#include "esp_http_server.h"
#include <stdbool.h>

/** OV2640 AI-Thinker: init, JPEG VGA. false — камеры нет, HTTP жив. */
bool fox_cam_init(void);
bool cam_ready(void);

esp_err_t cam_photo_handler(httpd_req_t *req);
esp_err_t cam_stream_handler(httpd_req_t *req);
