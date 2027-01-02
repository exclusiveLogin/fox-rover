# HLD — голова Pi, спинной мозг ESP32-S3, глаза ESP-CAM

Спецификация верхнего уровня. Детали протокола — `protocol-pi-s3.md`.
Принятые решения — `docs/adr/` (0004–0024). Железо — `docs/hardware/README.md`.

Эталон функций: [rover-esp32](https://github.com/exclusiveLogin/rover-esp32).
Код того проекта не копируется: слои, транспорт и привод здесь другие.

## Роли

| Узел | Роль | Делает | Не делает |
|---|---|---|---|
| Браузер | пульт | UI, стики, GameSir, CV-слои в canvas, WS-телеметрия | прямой доступ к ESP |
| Pi 3B+ | голова | HTTP-команды, WS, микшер XY→гусеницы, I2C PCA9685, прокси камеры, лог, OTA, позже лидары TS | PWM гусениц |
| ESP32-S3 | спинной мозг | L298N, link guard, UDP, WS2812, OTA | веб-пульт, микшер, сервы |
| ESP32-CAM | глаза | MJPEG, фото, подсветка GPIO, OTA | моторы, сервы, пульт |

Клиент говорит только с Pi (`:8080`). ESP32-S3 и ESP-CAM сидят в AP ровера `10.42.0.0/24`.
DHCP hostname: S3 **`fox-s3`**, CAM **`fox-cam`** (ADR 0018).

## Потоки

```
Браузер  --HTTP команды / WS телеметрия / MJPEG-->  nginx :8080
nginx    --proxy-->  robot/pi (HTTP+WS)  и  ESP-CAM MJPEG
Pi       --UDP :42001 команды-->  ESP32-S3
ESP32-S3 --UDP :42002 телеметрия-->  Pi
Pi       --I2C-->  PCA9685  -->  сервы подвеса X/Y (vision.json), позже двери/люки
ESP32-S3 --GPIO 1,2 EN + 4,5,6,7 PWM-->  L298N  -->  две гусеницы, 12 В
```

Сервис `esp-status.py` (`:8090`) остаётся до переноса OTA/статуса в `robot/pi`.
Реестр плат — `devices.json`. nginx уже отдаёт `/api/devices` и `/api/device/<id>`;
`/api/esp` — совместимость для S3.

## Слои Pi (CQRS + Clean Architecture)

DDD как отдельная церемония не требуется. Границы слоёв — обязательны.

```
site/                      presentation (React)
robot/pi/src/
  app/                     composition root
  presentation/http/       команды, snapshot, auth, health
  presentation/ws/         поток телеметрии
  application/commands/    Drive, SetStopMode, Estop, SetServo, SetCamera…
  application/queries/     GetSnapshot, GetLog, GetSettings
  application/handlers/
  application/fsm/         event → gate → guard → policy → state/lock
  application/guards/      link guard и следующие сторожа
  domain/                  Drive, Mixer, Telemetry, Servo, Camera, Lidar
  infrastructure/udp/      кадры 42001/42002
  infrastructure/i2c/      PCA9685
  infrastructure/lidar/    360 и линейный, TS (после волны пульта)
  infrastructure/log/      RAM-кольцо + файл сессии
  infrastructure/auth/     Tailscale vs env
```

Правила:

- домен не импортирует `dgram`, `ws`, `i2c-bus`, HTTP;
- команда меняет состояние и может породить UDP/I2C;
- запрос только читает snapshot / лог / настройки;
- микшер живёт в domain/application Pi; ESP получает уже `left`/`right`.

Прошивка S3 остаётся тонким C: `transport` / `drive` / `link_guard` / `telemetry` / `ota` / `led`.
Полный FSM с конфигом политик — на Pi; на S3 минимум на случай мёртвого Pi.
Полноценный CA на MCU не разворачиваем; порты драйвера (`L298N` сейчас, `IBT-2` позже) — да.

## Привод

Две гусеницы, один L298N, 12 В, два канала. В будущем — два одноканальных IBT-2
через тот же порт `TrackDriver`. Ток — отдельный слайс после IBT-2.

| GPIO S3 | Сигнал | Назначение |
|---|---|---|
| 1 | EN_L | enable левой стороны (ENA L298N) |
| 2 | EN_R | enable правой стороны (ENB L298N) |
| 4 | PWM_FL | PWM левой, вперёд |
| 5 | PWM_FR | PWM правой, вперёд |
| 6 | PWM_RR | PWM правой, назад |
| 7 | PWM_RL | PWM левой, назад |
| 48 | WS2812 | статус, уже в прошивке 0.1.2 |

GPIO 1 и 2 — enable 0/1. GPIO 4–7 — два PWM на сторону. Та же схема потом для IBT-2.
Левый канал L298N ← FL+RL, правый ← FR+RR.
Точные клеммы IN1…IN4 фиксируются на стенде и дописываются в hardware.

Режимы моста:

| Режим | EN | PWM пары | Смысл |
|---|---|---|---|
| Ход | HIGH | один PWM, второй 0 | скорость и направление |
| Выбег | LOW | оба 0 | мост отпущен |
| Ручник | HIGH | оба 0 | торможение без выката |

Центр стика = PWM 0. Что делать на нуле — выбег или ручник — задаёт тумблер в UI
(`stop_mode`). Пока тумблер не задан, default — выбег.

Два линка: оператор–Pi (WS) и Pi–S3 (UDP keepalive). Обрыв = стики в 0.
Дальше policy: тумблер UI; если выбег — ручник через 2000 мс.
Старт S3 до первого keepalive — тот же link guard, без отдельного boot-режима моста.
FSM/policy — `docs/sdd/fsm-policy.md`, ADR 0015 и 0017. ESTOP — ручник сразу.

PWM и enable сейчас с GPIO S3. MCP23017 (I2C→DIO) на верхнем ярусе для линий гусениц
не используем: лишняя задержка, обрыв шины, линии всё равно тянуть вниз к драйверам.

## Сервы

PCA9685 (в речи — «pwm» / ранее «pca8594») крутит сервы подвеса X/Y, не гусеницы. Привязка камеры и каналов — `robot/pi/vision.json`.
Мастер шины — **Pi**: PCA и Pi на втором ярусе, S3 и драйверы — в нижнем блоке.
I2C Pi→PCA короткий. Команда сервы не ходит на S3.

Пины ESP-CAM для серв не используем: камера подвижна, земля и шлейф хуже.

## Камера и CV

На Pi камеры нет. ESP-CAM проектируется со стримом
(`docs/sdd/esp-cam.md`, ADR 0011 и 0016): MJPEG `:81`, фото и подсветка на `:80`, OTA.
В `main` уже лежит OTA-заготовка 0.1.0 без глаз. Слайс 11 дописывает стрим к этой прошивке.
UI, nginx и CV сразу рассчитаны на MJPEG.

Подсветка — сигнал CAM: пульт шлёт `POST /cam/led` `{"on":true|false}`,
nginx/Pi кидает его на ESP-CAM `POST /led`. Пин держит сама камера.

ESP-CAM отдаёт MJPEG. Pi — единственный клиент CAM: поток `:81` поднимается,
пока есть зрители `/cam/stream`, и гаснет после последнего отвала.
nginx публикует `/cam/stream` с origin сайта. Браузер не ходит на IP камеры напрямую (Tailscale, CORS).

Поставка видео — HTTP MJPEG proxy: проще стыкуется с `<img>` и canvas CV.
UDP-кадры с камеры — запасной путь, если стенд покажет неприемлемую задержку.

Scene / Motion / POI / compositor входят в объём целиком, как в rover-esp32:
слои, плитки, solo, параметры, вебка как запасной источник. Канон — `docs/sdd/ui-parity.md`.
Считаются в браузере поверх проксированного потока, в разрешении камеры.
Старые потолки ESP (Motion 320×240, poll) не переносим. CV на Pi в этой волне не кладём:
оверлей и так живёт в браузере рядом с видео.

## Телеметрия UI

В rover-esp32 OSD брал `/api/status` polling раз в 5 с — экономия ESP.
Здесь клиент открывает WS на Pi, OSD живой. HTTP snapshot — первый кадр и отладка.

Поля OSD как в rover-esp32 плюс гусеницы: связь, RSSI, IP, uptime, heap, PSRAM, CPU,
клиенты стрима, LED, left/right, stop_mode, PWM, возраст кадра.
Позже: ток IBT-2, углы серв. Полный список — `docs/sdd/ui-parity.md`.

## Лог

На сессию питания Pi: кольцо в RAM + временный файл. Рестарт сервиса файл сессии
не обязан переживать. Долгий архив не делаем.

## Доступ к пульту

Пока без полноценных учёток.

- IP клиента в Tailscale (`100.64.0.0/10`) — кнопка входа без логина и пароля.
- Заход на UI с самой Pi (loopback и свои адреса хоста) — так же без пароля.
- Клиент точки Pi (`fox-rover`, `10.42.0.0/24`) и любой другой недоверенный адрес —
  форма; логин/пароль из env (`robot/pi/.env`, образец `.env.example`).
  В репозиторий секреты не кладём. Для стенда допустимы `admin`/`admin` только в env.

Проверка IP — на Pi (и при необходимости nginx `X-Forwarded-For` с docker).

Экраны входа и витрины — `docs/sdd/site-shell.md`, ADR 0023:
`/login` (частичный лендинг kitsune), `/about` (лиса, проект, создатель),
OTA в шапке при обновлении и полные виджеты Pi/S3/CAM на `/devices`.
Редизайн плавности UI — отдельный трек и коммит (ADR 0024), не внутри функционального слайса.

## Что уже есть в прошивке и куда денется

- HTTP `:80` `/api/version`, `/api/ota`, `/api/ota/status` — остаётся.
- DHCP hostname S3 с прошивки 0.2.0: `fox-s3` (слайс 02).
- CAM уже в репо: OTA 0.1.0, hostname `fox-cam`, образ `/firmware/esp32cam/fox_rover_cam-ota.bin`.
  MJPEG/фото/`/led` в заготовке ещё нет — слайс 11.
- UDP-заглушка `:5000` (`pong`) снята в 0.2.0; хук `led_udp_pulse` на боевых кадрах `:42001`.
- WS2812 GPIO48 — остаётся; жёлтый канал 50% поверх FSM значит UDP-обмен.
- Цвета с 0.2.0: клиент зелёный, линк с Pi без клиента синий, отвал красный (ADR 0019).
  На `link_lost` отдельный `drive_lock` и свой цвет LED пока не ставим.

## Следующая волна после пульта

- Лидары 360 и линейный на Pi, TypeScript: `docs/sdd/lidar.md`, ADR 0020.
- GameSir по BT в браузере, карта кнопок/тумблеров, страница назначений,
  опциональное скрытие UI: `docs/sdd/input-map.md`, ADR 0021.

## Вне этих волн

ROS 2, IMU/SLAM, ток L298N, двери/люки как изделия, TLS/подпись OTA.
Порт `TrackDriver` и каналы PCA под будущие сервы закладываются сразу.
