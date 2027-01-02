# Устройства (devices.json) и мульти-девайс бэкенд

Раньше Pi знал ровно одну железку (ESP32-S3) — всё было зашито: путь `firmware/dist/esp32s3`,
DHCP-hostname S3 `fox-s3` (слайс 02; раньше плата представлялась как `espressif`).

## Конфиг: `devices.json` (корень репо)

```json
{
  "ota_base": "http://10.42.0.1:8080/firmware",
  "devices": [
    {
      "id": "rover",
      "name": "ESP32-S3 · нижний уровень",
      "chip": "esp32s3",
      "mac": "1c:db:d4:74:7d:38",
      "hostname": "fox-s3",
      "dist": "firmware/dist/esp32s3",
      "ota_bin": "fox_rover-ota.bin"
    },
    {
      "id": "cam",
      "name": "ESP32-CAM",
      "chip": "esp32",
      "mac": null,
      "hostname": "fox-cam",
      "dist": "firmware/dist/esp32cam",
      "ota_bin": "fox_rover_cam-ota.bin"
    }
  ]
}
```

Поля: `id` — ключ в API; `name` — подпись в UI; `chip` — каталог в `firmware/dist` (и в URL
`/firmware/<chip>/...`); `mac` / `hostname` — чем опознать в DHCP-подписях; `dist`/`ota_bin` —
где лежит образ.

Как опознаётся устройство на Pi (`tools/esp-status.py`):
1. по MAC в лизах `/var/lib/NetworkManager/dnsmasq-uap0.leases`;
2. если MAC не задан/не найден — по DHCP-хостнейму;
3. если и так нет — используется прошлый известный IP из состояния.

Прошивка ESP32-CAM ставит hostname `fox-cam`, ESP32-S3 с 0.2.0 — `fox-s3`
(`CONFIG_FOX_HOSTNAME` + `esp_netif_set_hostname`). MAC S3 по-прежнему запасной ключ,
если лиз ещё со старым именем.

## API (порт 8090 на Pi, nginx проксирует)

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/api/devices` | список: Pi (`kind=git`) + платы из `devices.json` |
| GET | `/api/device/<id>` | статус одного устройства (`pi`, `rover`, `cam`) |
| POST | `/api/device/<id>/update` | OTA платы (`?force=1`) или `git pull --ff-only` для `pi` |
| POST | `/api/device/<id>/check` | сверка прошивки или `git fetch` для `pi` |
| GET/POST | `/api/esp`, `/api/esp/update`, `/api/esp/check` | совместимость: то же для `id=rover` |

Pi не в `devices.json`: обновление софта головы — Git, не OTA.

Состояние попытки на каждое устройство: `/var/lib/fox-rover/<id>.json`.

## Раздача образов

`docker-compose.yml` монтирует весь `firmware/dist` → `/srv/firmware`, nginx отдаёт
`/firmware/<chip>/<файл>`. Старый плоский путь `/firmware/fox_rover-ota.bin` оставлен
алиасом на `esp32s3/fox_rover-ota.bin` (прошивки ≤ 0.1.2, где URL был зашит в Kconfig).

## UI

Страница `/devices`: виджет Pi (`PiStatus`) и `EspStatus` на S3/CAM.
`site/src/Devices.tsx` умеет тот же список из `/api/devices`.

## Прошивки

| Проект | Чип | Flash | LED |
|---|---|---|---|
| `firmware/esp32s3` | ESP32-S3 | 16 МБ | WS2812 (GPIO48), цвета |
| `firmware/esp32cam` | ESP32 | 4 МБ | LED-flash (GPIO4), паттерны: heartbeat / двойная вспышка (запрос к Pi) / тройное мерцание (UDP) / частое мигание (нет связи) |

Сборка: `tools/build-firmware.sh esp32s3` и `tools/build-firmware.sh esp32cam`
(второй пакует `fox_rover_cam-ota.bin` + `fox_rover_cam-factory.bin`).
