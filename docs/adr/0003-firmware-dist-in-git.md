# 0003 — Образы прошивки коммитятся в git, OTA раздаёт Pi

## Контекст

Нужны две вещи: (1) каркас OTA в прошивке ESP32-S3, (2) возможность прошить/обновить
ESP с Raspberry Pi. Ставить ESP-IDF на Pi 3B+ (1 ГБ, aarch64) — минуты сборки и риск OOM
на каждый образ; выкатка должна быть простой.

## Решение

- Сборка прошивки — только на хосте (`tools/build-firmware.sh`: `pio run` + `esptool merge_bin`).
- Результат (`firmware/dist/esp32s3/`: `fox_rover-ota.bin`, `fox_rover-factory.bin`) коммитится
  в git — как `site/dist` (см. ADR 0002).
- Pi раздаёт образы тем же nginx: `./firmware/dist/esp32s3 → /srv/firmware:ro` (alias `/firmware/`),
  URL по умолчанию `http://10.42.0.1:8080/firmware/fox_rover-ota.bin`.
- Первичная прошивка — `tools/flash-from-pi.sh` (esptool в venv `~/.venvs/esptool`) по serial.
- OTA-триггер — `tools/ota-push.sh <ip-esp>` → `POST http://<ip>/api/ota`.

## Подробности раскладки

`partitions.csv` под 4 МБ flash: `factory` + `ota_0` + `ota_1` по 1.125 МБ (приложение ~950 КБ,
влезает). Модуль может быть 4/8/16 МБ — раскладка валидна на всех.

## Последствия

- В git лежат бинари ~2 МБ на сборку — история растёт, но зато деплой на Pi = `git pull`.
- Ручной шаг: после правок прошивки не забыть `tools/build-firmware.sh` перед коммитом.
- Безопасность заглушки: HTTP без TLS, без подписи образа, `/api/ota` без авторизации.
  Для продакшена — HTTPS/подпись/Secure Boot (отдельное решение).
