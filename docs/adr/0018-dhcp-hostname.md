# 0018 — DHCP hostname: `fox-s3` и `fox-cam`

## Контекст

Сейчас ESP32-S3 в AP представляется стандартным hostname `espressif`.
Реестр `devices.json` опознаёт S3 по MAC, CAM уже с hostname `fox-cam`.
Целевой discovery для обеих плат — стабильные hostname `fox-s3` и `fox-cam`.

## Решение

- ESP32-S3: DHCP hostname **`fox-s3`**.
- ESP32-CAM: DHCP hostname **`fox-cam`**.
- Pi ищет платы в лизах AP по этим именам. Env: `FOX_S3_HOSTNAME`, `FOX_CAM_HOSTNAME`.
- Статический IP в env остаётся запасным override (`FOX_S3_CMD_HOST`), не основным discovery.

Смена hostname S3 входит в слайс протокола: прошивка выставляет `fox-s3`,
`esp-status.py` и будущий `robot/pi` ищут уже его.

## Последствия

- После OTA S3 старый лиз `espressif` пропадает; discovery смотрит только `fox-s3`.
- Документация выкладки (`docs/deploy.md`) обновляется вместе со слайсом, не раньше кода.
