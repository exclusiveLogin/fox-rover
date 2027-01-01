# OTA и прошивка ESP32-S3

Заглушка OTA уже в прошивке: ESP32-S3 поднимает HTTP-сервер, отдаёт версию и по команде
скачивает новый образ с Pi. Сборка ESP-IDF на самой Pi не нужна — бинари лежат в git
(`firmware/dist/esp32s3/`), как `site/dist`.

## Что в прошивке

- раскладка `partitions.csv`: `factory` + два слота OTA (`ota_0`, `ota_1`), по 1.125 МБ — под 4 МБ flash
- `GET /api/version` → `{"name","version","idf","partition","ota_url"}`
- `POST /api/ota` с телом-URL (или пустым — возьмёт `CONFIG_FOX_OTA_URL`) → 202, качает образ,
  пишет в свободный слот, переключает загрузку, перезагружается
- `esp_ota_mark_app_valid_cancel_rollback()` после успешного старта + `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y`:
  если новый образ не поднялся — загрузчик откатит предыдущий
- Wi-Fi: STA к точке доступа Pi (`fox-rover` / `foxonline`), 2.4 ГГц (ESP32-S3 не умеет 5 ГГц)
- настройки в `main/Kconfig.projbuild`: SSID, пароль, URL образа по умолчанию

## Сборка (на хосте, где PlatformIO)

```bash
tools/build-firmware.sh
```

Скрипт: `pio run`, затем `esptool merge_bin` → в `firmware/dist/esp32s3/`:

| Файл | Что это | Куда |
|---|---|---|
| `fox_rover-ota.bin` | образ приложения для OTA | качать по HTTP |
| `fox_rover-factory.bin` | склеенный образ (bootloader + partitions + otadata + app) | писать с `0x0` |

Бинари коммитятся (`.gitignore`: `!firmware/dist/**`).

## Первичная прошивка (с Pi, по serial)

ESP подключается к Pi по UART/USB (`/dev/serial0` или `/dev/ttyUSB0`):

```bash
# на Pi
python3 -m venv ~/.venvs/esptool && ~/.venvs/esptool/bin/pip install esptool   # один раз
tools/flash-from-pi.sh /dev/serial0
```

Пишет `fox_rover-factory.bin` целиком с адреса `0x0`.

## OTA (по Wi-Fi, с Pi)

Pi раздаёт образы тем же nginx: `http://10.42.0.1:8080/firmware/fox_rover-ota.bin`
(volume `./firmware/dist/esp32s3:/srv/firmware:ro`; `location /firmware/ { alias /srv/firmware/; }`).

```bash
# на Pi, ESP уже в сети (видно по /api/version)
tools/ota-push.sh 10.42.0.50

# проверить, что версия сменилась
curl http://10.42.0.50/api/version
```

`ota-push.sh` делает `POST /api/ota` с URL по умолчанию
(`http://10.42.0.1:8080/firmware/fox_rover-ota.bin`), можно передать свой URL вторым аргументом.

## Порядок обновления прошивки

1. на хосте: правки в `firmware/esp32s3/`, `tools/build-firmware.sh`
2. `git add firmware/dist && git commit && git push` (PR → main)
3. на Pi: `cd ~/fox-rover && git pull --ff-only` — новые бинари сразу доступны по HTTP
4. `tools/ota-push.sh <ip-esp>`; через ~15 с `curl http://<ip-esp>/api/version` покажет новую версию

## Известные ограничения

- HTTP без TLS (заглушка): `CONFIG_ESP_HTTPS_OTA_ALLOW_HTTP=y`. Для продакшена — https или подпись образа
- нет проверки подписи (`esp_secure_boot` не включён) — любой в сети может подсунуть образ
- `esp_http_server` поднят на 80 порту без авторизации — пока норм для стенда
- 4 МБ flash: слоты по 1.125 МБ, запас ~170 КБ; при росте образа перейдём на 8 МБ раскладку
