# 0016 — ESP-CAM: OTA-заготовка уже в репо, глаза дописываем в слайсе 11

## Контекст

Глаза ровера — отдельная ESP32-CAM. В `main` уже лежат исходники `firmware/esp32cam/`
и образы `firmware/dist/esp32cam/` (OTA 0.1.0): Wi-Fi, hostname `fox-cam`,
`/api/version`, `/api/ota`, LED-паттерны GPIO4. MJPEG, `/photo`, `/led`, `/api/client`
в этой заготовке ещё нет.

Реестр плат — `devices.json` (`docs/devices.md`). Образ CAM:
`/firmware/esp32cam/fox_rover_cam-ota.bin`.

Пульт, прокси и CV сразу рассчитываются на стрим.

## Решение

- Проектируем CAM как глаза с MJPEG, снимком, подсветкой и OTA (`docs/sdd/esp-cam.md`, ADR 0011).
  Ручка подсветки обязательна: `GET/POST /led`.
- Слайс 11 опирается на уже лежащую заготовку: сверяем с `esp-cam.md` и дописываем глаза.
  Отдельную «папку пользователя» больше не ждём.
- Образы остаются в `firmware/dist/esp32cam/` (`VERSION`, `fox_rover_cam-ota.bin`,
  `fox_rover_cam-factory.bin`), в git как ADR 0003.
- nginx уже отдаёт `/firmware/` → `firmware/dist/`. Путь образа CAM —
  `/firmware/esp32cam/fox_rover_cam-ota.bin`.
- DHCP hostname CAM: **`fox-cam`** (уже в прошивке 0.1.0, ADR 0018).
- На CAM остаются глаза: стрим, фото, подсветка, OTA.

Дефолтный URL образа CAM: `http://10.42.0.1:8080/firmware/esp32cam/fox_rover_cam-ota.bin`.

## Последствия

- Слайс 11 не блокируется отсутствием исходников: они в репо.
- Живой стрим появится после дописки MJPEG и прокси `/cam/`.
- Виджет статуса CAM уже есть на лендинге через `/api/devices`; целевой UI — `/settings`.
