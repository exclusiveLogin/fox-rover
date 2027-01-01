# OTA и прошивка ESP32-S3

Заглушка OTA уже в прошивке: ESP32-S3 поднимает HTTP-сервер, отдаёт версию и по команде
скачивает новый образ с Pi. Сборка ESP-IDF на самой Pi не нужна — бинари лежат в git
(`firmware/dist/esp32s3/`), как `site/dist`.

## Как идёт сверка версий (и чего в ней пока нет)

**Важно:** сейчас проверка — не pull-опрос, а push. ESP сам никуда не ходит за версией:

1. Версия зашита в бинарь (`PROJECT_VER` в `CMakeLists.txt` → `esp_app_desc_t.version`,
   отдаётся в `GET /api/version`). Отдельного хранилища версии на ESP нет.
2. Хост (Pi) решает, что пора обновиться, и шлёт `POST /api/ota` (скрипт `tools/ota-push.sh`).
3. ESP качает образ по URL из тела запроса (по умолчанию `http://10.42.0.1:8080/firmware/fox_rover-ota.bin`
   — тот же nginx на Pi) и **пишет его в свободный OTA-слот**: `ota_0` (0x140000) или `ota_1`
   (0x260000) — тот, что не текущий; `factory` (0x20000) не трогается.
4. `esp_https_ota_finish()` записывает в раздел `otadata` (0xf000), с какого слота грузиться,
   и ESP перезагружается.
5. Загрузчик читает `otadata` и стартует приложение из нового слота.
6. Приложение при успешном старте вызывает `esp_ota_mark_app_valid_cancel_rollback()` —
   образ помечается как рабочий. Если прошивка не поднялась, загрузчик откатится на предыдущий слот
   (`CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE=y`).

Сверка и обновление из UI:

- `tools/esp-status.py` раз в 8 с опрашивает ESP (`/api/version`), а раз в 10 минут
  (`CHECK_PERIOD=600`) делает полную сверку: перечитывает `firmware/dist/esp32s3/VERSION`
  и образ с диска, ставит `checked_at`.
- Если версия на ESP != `VERSION` → поднимается флаг `must_upd` (сам ничего не обновляет).
- `POST /api/esp/update` — запуск OTA по кнопке с сайта: проверяет, что образ есть
  (`firmware.available`), ESP онлайн и обновление ещё не идёт; иначе 409
  (`no_firmware` / `esp_offline` / `up_to_date` / `in_progress`). `?force=1` — принудительно,
  без проверки «уже актуальная».
- `POST /api/esp/check` — ручная сверка (кнопка «Проверить прошивку»).
- Каждая попытка пишется в `/var/lib/fox-rover/esp-status.json`: `from_version → to_version`,
  `from_partition`, `started_at`, `finished_at`, `status` (`running` / `ok` / `failed`), `error`.
  Статус закрывается по факту: ESP вернулся онлайн с версией `to_version` → `ok`;
  прошло 150 с без смены версии → `failed`. Откат делает загрузчик (rollback), метаданные
  попытки остаются на сайтах в виджете.
- Виджет `EspStatus`: жёлтый бейдж «есть обновление» + кнопка «0.1.0 → 0.1.1», выпадашка
  у статуса («Проверить прошивку», «Обновить принудительно»), строка последней попытки
  с датой/временем и статусом, `проверено <время>`.
- Целевой UI (ещё не сверстан): тот же виджет на `/settings`, плюс близнец для CAM;
  в шапке рабочего UI — короткая выпадашка только если есть обновление (ADR 0023).

Версия зашита в бинарь (`PROJECT_VER` → `esp_app_desc_t.version`), отдельного хранилища версии
на ESP нет — она и отдаётся в `GET /api/version`.

Чего нет: ESP не опрашивает хост сам (для этого нужен периодический `GET` версии с Pi и
`POST /api/ota` по таймеру), нет подписи образа и TLS.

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
- flash: модуль 16 МБ (esptool `flash_id`), слоты по 3 МБ; заголовок образа — 16 МБ
