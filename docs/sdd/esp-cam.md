# ESP-CAM — контракт глаз

Проект сразу со стримом (ADR 0011, 0016). Код rover-esp32 не копируем: те же функции глаз, другой контур — браузер ходит только на Pi.

В репо уже есть OTA-заготовка `firmware/esp32cam/` версии 0.1.0: hostname `fox-cam`,
`/api/version`, `/api/ota`, `/api/ota/status`. MJPEG, фото, `/led` и `/api/client`
дописываем в слайсе 11, сверив этот файл. UI, nginx и CV сразу рассчитаны на MJPEG.

## Роль

Плата в AP ровера. Pi находит её, проксирует видео, снимок и подсветку, при необходимости пушит OTA.
Подсветка (IR / flash) — GPIO самой CAM. Ручка живёт на ESP-CAM; Pi и пульт только кидают сигнал.
Моторы, сервы, пульт, CV — не на CAM.

## Сеть

| Параметр | Значение |
|---|---|
| Режим | STA |
| SSID / пароль | как у S3: AP `fox-rover` |
| Hostname DHCP | `fox-cam` |
| HTTP управление | порт 80 |
| MJPEG | порт 81 |

## HTTP :80

| Метод | Путь | Смысл |
|---|---|---|
| GET | `/api/version` | `name`, `version`, `idf`, `partition`, `ota_url` |
| POST | `/api/ota` | тело — URL образа или пусто → default |
| GET | `/api/ota/status` | `active`, `phase`, `read`, `total`, `percent` |
| GET | `/photo` | один JPEG |
| GET | `/led` | состояние подсветки, JSON `{"on":true\|false}` |
| POST | `/led` | сигнал: тело `{"on":true}` или `{"on":false}` — CAM ставит GPIO |
| POST | `/led/toggle` | переключить, как в rover-esp32 |
| POST | `/api/client` | Pi сообщает присутствие пульта: `{"on":true\|false}` |

Default `ota_url`: `http://10.42.0.1:8080/firmware/esp32cam/fox_rover_cam-ota.bin`.

После OTA — reboot, `esp_ota_mark_app_valid_cancel_rollback` при успешном старте.

Заготовка 0.1.x отдаёт OTA-тройку. Слайс 11 (прошивка **0.2.0**) добавляет `/photo`, `/led`, `/api/client` и MJPEG `:81`. **0.2.1** поднимает стек и не откатывает OTA, если камера или `:81` не встали. **0.2.2** после init камеры возвращает GPIO4 вспышке и каждый тик держит уровень фонарика. **0.2.3**: 6 неудачных проб Pi подряд → Wi‑Fi reconnect, 10 реконнектов без успеха → ребут. Кадры смотрим только пока открыт `:81`: 20 подряд `fb_get` fail → ребут камеры. Обрыв `send_chunk` — обычный стоп стрима, не ошибка линка. Перед OTA останавливаем `:81` и `esp_camera_deinit()`: на 0.2.1 камера жива во время записи flash, плата падает примерно на 20% скачивания и остаётся на старом слоте.

## MJPEG :81

Отдельный поток, как в rover-esp32: `multipart/x-mixed-replace`, JPEG.
Ориентир кадра: VGA 640×480, умеренный fps (на CAM эталона ~20).
Лимит одновременных клиентов стрима — на стороне CAM. Снаружи клиент один — Pi: он поднимает `:81` только пока есть зрители `/cam/stream` и раздаёт кадры сам. Последний зритель ушёл — Pi рвёт линк с CAM.

Путь на порту 81 у эталона — корень `/`. В контракте Pi фиксируем upstream `http://<cam-ip>:81/`.

## Что публикует nginx `:8080`

Браузер не открывает IP камеры (Tailscale, CORS).

| Снаружи | Куда |
|---|---|
| `GET /cam/stream` | Pi держит один CAM `:81` on-demand и раздаёт MJPEG зрителям, без буферизации |
| `GET /cam/photo` | CAM `:80/photo` |
| `GET /cam/led` | CAM `:80/led` |
| `POST /cam/led` | CAM `:80/led` — тело `{"on":true\|false}` |
| `POST /cam/led/toggle` | CAM `:80/led/toggle` |
| — | `POST /api/client` снаружи не публикуем: шлёт только Pi |
| `/firmware/esp32cam/` | `firmware/dist/esp32cam/` (уже так на `main`) |

CV (Scene / Motion / POI) читает уже `/cam/stream`.

## Подсветка

Сигнал пульта: браузер → Pi (`POST /cam/led`) → ESP-CAM `POST /led`.
CAM сама держит пин (на AI-Thinker обычно GPIO 4) и отвечает актуальным `{"on":...}`.
LED — короткий polling-запрос на `:80`, поток `:81` для него не нужен.
Состояние подсветки можно класть в snapshot Pi рядом с признаком «CAM онлайн».

Два режима того же светодиода (ADR 0019):

- клиент есть (`POST /api/client` `{"on":true}`): гасим LED, дальше фонарик с UI;
- клиента нет: статус по приоритету — линк с Pi синий, отвал/нет Wi-Fi красный.

Браузер CAM напрямую не видит: присутствие клиента шлёт Pi при `ws_up` / `ws_down` и повторяет на пробе CAM, если плата перезагрузилась.

## Чего нет на CAM

- `/api/control`, моторы, сервы, пульт, статика UI
- UDP кадров в этой волне (запасной путь — ADR 0011)
- логика микшера и FSM ровера

## Раскладка

Уже в репо:

```
firmware/esp32cam/          исходники OTA-заготовки 0.1.0
firmware/dist/esp32cam/     VERSION + fox_rover_cam-ota.bin + fox_rover_cam-factory.bin
devices.json                id=cam, hostname fox-cam, mac e0:8c:fe:30:5b:b4
```

Сборка: `tools/build-firmware.sh esp32cam`. Pi раздаёт образы и после слайса 11 проксирует поток.
