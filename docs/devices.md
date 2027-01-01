# Устройства (devices.json) и мульти-девайс бэкенд

Раньше Pi знал ровно одну железку (ESP32-S3) — всё было зашито: путь `firmware/dist/esp32s3`,
DHCP-хостнейм `espressif`, один `/api/esp`. С появлением ESP32-CAM это переехало в реестр.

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
      "hostname": "espressif",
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

Прошивка ESP32-CAM ставит hostname `fox-cam` (`CONFIG_FOX_HOSTNAME`) через
`esp_netif_set_hostname`, поэтому её достаточно, даже пока MAC неизвестен. ESP32-S3 оставлен
на дефолтном `espressif`, но у него прописан MAC — опознаётся однозначно.

## API (порт 8090 на Pi, nginx проксирует)

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/api/devices` | список устройств со статусами (id, name, chip + состояние) |
| GET | `/api/device/<id>` | статус одного устройства |
| POST | `/api/device/<id>/update` | запуск OTA (`?force=1` — принудительно) |
| POST | `/api/device/<id>/check` | ручная сверка версий/образов |
| GET/POST | `/api/esp`, `/api/esp/update`, `/api/esp/check` | совместимость: то же для `id=rover` |

Состояние попытки на каждое устройство: `/var/lib/fox-rover/<id>.json`.

## Раздача образов

`docker-compose.yml` монтирует весь `firmware/dist` → `/srv/firmware`, nginx отдаёт
`/firmware/<chip>/<файл>`. Старый плоский путь `/firmware/fox_rover-ota.bin` оставлен
алиасом на `esp32s3/fox_rover-ota.bin` (прошивки ≤ 0.1.2, где URL был зашит в Kconfig).

## UI

`site/src/Devices.tsx` берёт `/api/devices` и рисует по виджету `EspStatus` на каждое
устройство (`id`, `name`, `chip`), опрос — по `/api/device/<id>`.

## Прошивки

| Проект | Чип | Flash | LED |
|---|---|---|---|
| `firmware/esp32s3` | ESP32-S3 | 16 МБ | WS2812 (GPIO48), цвета |
| `firmware/esp32cam` | ESP32 | 4 МБ | LED-flash (GPIO4), паттерны: heartbeat / двойная вспышка (запрос к Pi) / тройное мерцание (UDP) / частое мигание (нет связи) |

Сборка: `tools/build-firmware.sh esp32s3` и `tools/build-firmware.sh esp32cam`
(второй пакует `fox_rover_cam-ota.bin` + `fox_rover_cam-factory.bin`).
