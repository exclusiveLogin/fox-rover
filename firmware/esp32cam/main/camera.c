/**
 * Глаза ESP32-CAM: OV2640, JPEG, фото :80 и MJPEG :81.
 * Пины AI-Thinker. Код rover-esp32 не копируем.
 */

#include "camera.h"

#include <stdio.h>
#include <string.h>

#include "esp_camera.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define TAG "fox_cam_eye"

/* Пауза между кадрами MJPEG: отдаёт процесс управляющему httpd :80. */
#ifndef CAM_STREAM_INTERVAL_MS
#define CAM_STREAM_INTERVAL_MS 40
#endif

#define CAM_PIN_PWDN 32
#define CAM_PIN_RESET -1
#define CAM_PIN_XCLK 0
#define CAM_PIN_SIOD 26
#define CAM_PIN_SIOC 27
#define CAM_PIN_D7 35
#define CAM_PIN_D6 34
#define CAM_PIN_D5 39
#define CAM_PIN_D4 36
#define CAM_PIN_D3 21
#define CAM_PIN_D2 19
#define CAM_PIN_D1 18
#define CAM_PIN_D0 5
#define CAM_PIN_VSYNC 25
#define CAM_PIN_HREF 23
#define CAM_PIN_PCLK 22

static bool s_ready = false;
static volatile int s_streaming = 0;
static volatile int s_frame_fails = 0;

bool cam_ready(void)
{
    return s_ready;
}

bool cam_streaming(void)
{
    return s_streaming != 0;
}

int cam_frame_fails(void)
{
    return s_frame_fails;
}

bool fox_cam_init(void)
{
    camera_config_t cfg = {
        .pin_pwdn = CAM_PIN_PWDN,
        .pin_reset = CAM_PIN_RESET,
        .pin_xclk = CAM_PIN_XCLK,
        .pin_sccb_sda = CAM_PIN_SIOD,
        .pin_sccb_scl = CAM_PIN_SIOC,
        .pin_d7 = CAM_PIN_D7,
        .pin_d6 = CAM_PIN_D6,
        .pin_d5 = CAM_PIN_D5,
        .pin_d4 = CAM_PIN_D4,
        .pin_d3 = CAM_PIN_D3,
        .pin_d2 = CAM_PIN_D2,
        .pin_d1 = CAM_PIN_D1,
        .pin_d0 = CAM_PIN_D0,
        .pin_vsync = CAM_PIN_VSYNC,
        .pin_href = CAM_PIN_HREF,
        .pin_pclk = CAM_PIN_PCLK,
        .xclk_freq_hz = 20000000,
        .ledc_timer = LEDC_TIMER_0,
        .ledc_channel = LEDC_CHANNEL_0,
        .pixel_format = PIXFORMAT_JPEG,
        .frame_size = FRAMESIZE_VGA,
        .jpeg_quality = 12,
        .fb_count = 2,
        .fb_location = CAMERA_FB_IN_PSRAM,
        .grab_mode = CAMERA_GRAB_LATEST,
    };

    esp_err_t err = esp_camera_init(&cfg);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "camera init failed: %s", esp_err_to_name(err));
        s_ready = false;
        return false;
    }
    s_ready = true;
    ESP_LOGI(TAG, "camera: VGA JPEG");
    return true;
}

void cam_release(void)
{
    if (!s_ready) {
        return;
    }
    esp_camera_deinit();
    s_ready = false;
    s_streaming = 0;
    ESP_LOGW(TAG, "camera: released for OTA");
}

esp_err_t cam_photo_handler(httpd_req_t *req)
{
    if (!s_ready) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "no camera");
        return ESP_FAIL;
    }
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "capture");
        return ESP_FAIL;
    }
    httpd_resp_set_type(req, "image/jpeg");
    httpd_resp_set_hdr(req, "Content-Disposition", "inline; filename=photo.jpg");
    esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    return res;
}

esp_err_t cam_stream_handler(httpd_req_t *req)
{
    if (!s_ready) {
        httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "no camera");
        return ESP_FAIL;
    }

    static const char *BOUNDARY = "frame";
    char part[96];
    esp_err_t res = ESP_OK;

    httpd_resp_set_type(req, "multipart/x-mixed-replace;boundary=frame");
    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

    s_streaming = 1;
    s_frame_fails = 0;
    while (res == ESP_OK) {
        camera_fb_t *fb = esp_camera_fb_get();
        if (!fb) {
            /* Камера не отдала кадр: это не обрыв клиента. */
            s_frame_fails++;
            ESP_LOGW(TAG, "frame capture fail %d", s_frame_fails);
            vTaskDelay(pdMS_TO_TICKS(50));
            continue;
        }
        s_frame_fails = 0;
        int n = snprintf(part, sizeof(part),
                         "--%s\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n",
                         BOUNDARY, (unsigned)fb->len);
        res = httpd_resp_send_chunk(req, part, n);
        if (res == ESP_OK) {
            res = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
        }
        if (res == ESP_OK) {
            res = httpd_resp_send_chunk(req, "\r\n", 2);
        }
        esp_camera_fb_return(fb);
        /* send fail = Pi закрыл :81 или сеть моргнула; Wi-Fi recovery смотрит пробу. */
        /* Отдаём процесс: без паузы цикл потока съедает ядро, и управляющий
         * httpd :80 (LED/фото/версия) перестаёт отвечать — соединения рвутся. */
        if (res == ESP_OK) {
            vTaskDelay(pdMS_TO_TICKS(CAM_STREAM_INTERVAL_MS));
        }
    }
    s_streaming = 0;
    httpd_resp_send_chunk(req, NULL, 0);
    return res;
}
