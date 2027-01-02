# Доступ стенда

Снимок на старте захода 02–06. Обновлять при каждом live-заходе.

## Хост агента

- ОС: Windows, PowerShell
- Node, PlatformIO 6.2.0, `bash` есть
- Сборка прошивки: `bash tools/build-firmware.sh esp32s3`

## Pi

| Канал | Адрес | Статус на старте |
|---|---|---|
| HTTP LAN | `http://192.168.31.148:8080` | жив, `/api/devices` отвечает |
| HTTP Tailscale | `http://100.96.82.65:8080` | жив |
| SSH | `fox@192.168.31.148` | ключ `~/.ssh/id_ed25519` **не принят** (`Permission denied`) |
| Сервис `robot/pi` `:8100` | — | после слайса 01 на Pi не выкладывался |
| nginx `/health` | `:8080/health` | HTML лендинга, не health сервиса |

Выкладка без SSH: пользователь делает `git pull` в `~/fox-rover` и поднимает `robot/pi`. Команды — в отчёте слайса.

## Платы в AP

| id | hostname сейчас | IP | версия | online |
|---|---|---|---|---|
| rover (S3) | на плате ещё `espressif` до OTA 0.2.0; в репо уже `fox-s3` | `10.42.0.24` | 0.1.2 live / 0.2.0 dist | да |
| cam | `fox-cam` | `10.42.0.167` | 0.1.0 | да |

MAC S3: `1c:db:d4:74:7d:38`. Discovery по MAC переживает смену hostname; реестр всё равно переводим на `fox-s3`.

## Порты протокола

- S3 команды UDP `42001`
- Pi телеметрия UDP `42002`
- Заглушка S3 `:5000` снимается в слайсе 02

## Что агент может сам

- HTTP Pi `:8080` с LAN/Tailscale
- Host-тесты, fake S3, сборка прошивки
- OTA через `POST /api/device/rover/update` **после** того, как новый dist уже на Pi

## Что без SSH не закрыть

- чтение DHCP-лизов (`fox-s3`)
- логи `robot/pi` на Pi
- `git pull` / рестарт сервиса на Pi
