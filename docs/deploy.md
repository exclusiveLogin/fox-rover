# Развёртывание и обновление

Как устроен комплекс на Pi и что делать, чтобы выкатить изменения.

## Состав

| Часть | Путь | Роль | Сборка |
|---|---|---|---|
| Прошивка | `firmware/esp32s3/` | нижний уровень: моторы, энкодеры, стоп, датчики | `pio run` (ESP-IDF 5.x, PlatformIO) |
| Сервис Pi | `robot/pi/` | мозг: команды, телеметрия, камера | `npm run build` → `dist`, `npm start` |
| Сайт | `site/` | UI React+Vite: login, ABOUT, пульт; тема light/dark | `npm run build` → `site/dist` (коммитится в git) |
| Раздача | `deploy/Dockerfile`, `deploy/nginx.conf`, `docker-compose.yml` | nginx:1.27-alpine (образ с `/srv/site`, `/srv/firmware`), порт 8080 | `docker compose up -d --build` |
| Инфраструктура Pi | systemd + NetworkManager | git, docker+compose, tailscale, AP `uap0` | настроено один раз |

## Адреса сайта

- LAN: `http://192.168.31.148:8080`
- Tailscale (откуда угодно, в т.ч. LTE): `http://100.96.82.65:8080`
- Из AP ровера: `http://10.42.0.1:8080`

## Автозапуск на Pi

Всё поднимается само после перезагрузки (проверено reboot'ом):

- `docker.service` — enabled; контейнер `fox-rover-site` с политикой `unless-stopped`
- `uap0.service` — enabled; создаёт `uap0` до старта NetworkManager, профиль `rover-ap` поднимается автоматически
- `tailscaled.service` — enabled; узлы в tailnet: `foxpi` = 100.96.82.65, host `home-pc` = 100.111.90.93
- `fox-rover-api.service` — enabled (root, `tools/fox-rover-api.service`): `node dist/index.js` в `~/fox-rover/robot/pi`. Без него nginx отдаёт 502 на `/api/session` и войти на сайт (в т.ч. по Tailscale) нельзя.

## Обновление сайта

На хосте:

```bash
cd site && npm run build          # если менялся контент/стили
cd .. && git add -A && git commit && git push   # main (через PR или прямо)
```

На Pi:

```bash
cd ~/fox-rover
git pull --ff-only
```

Этого достаточно, потому что `site/dist` **примонтирован в контейнер bind-монтом**
(`./site/dist:/srv/site:ro`), а не запечён в образ: nginx читает файлы с диска,
пересборка образа не нужна.

Нюансы:

| Что менял | Что сделать на Pi |
|---|---|
| только `site/dist` | `git pull` (индекс nginx-кеша обновляется ≤30 с; хочешь сразу — `docker compose exec site nginx -s reload`) |
| только `firmware/dist` | `git pull` — файлы сразу по `/firmware/...` (nginx читает с диска) |
| `deploy/nginx.conf` | `docker compose restart site` или `docker compose exec site nginx -s reload`. Важно: `git pull` переписывает файл (новый inode), а bind-mount файла держит старый — без restart контейнер видит старый конфиг |
| `deploy/Dockerfile` | `docker compose up -d --build` |
| `docker-compose.yml` | `docker compose up -d` |
| нужен свежий образ nginx | `docker compose pull && docker compose up -d` |

`docker compose up -d` идемпотентен: если конфиг не менялся, контейнер не пересоздаётся.

## Статус устройств на сайте

Страница `/devices`: виджеты Pi (Git), S3 и CAM (OTA).

`tools/esp-status.py` (systemd-юнит `tools/esp-status.service`) опрашивает ESP раз в 8 с
и отдаёт `http://0.0.0.0:8090/api/esp`; nginx (`location = /api/esp`) проксирует это в сайт.
IP ESP берётся из DHCP-лизов Pi (`/var/lib/NetworkManager/dnsmasq-uap0.leases`): S3 — hostname `fox-s3` (или MAC), CAM — `fox-cam`.

Установка на Pi (один раз):

```bash
sudo cp ~/fox-rover/tools/esp-status.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now esp-status
curl -s http://127.0.0.1:8090/api/esp
```

## Обновление прошивки

С хоста, по USB: `tools/build-firmware.sh` (сборка + упаковка в `firmware/dist/esp32s3/`),
затем прошивка и OTA — см. `docs/ota.md`:

- с Pi по serial: `tools/flash-from-pi.sh /dev/serial0` (первичная)
- с Pi по Wi-Fi: `tools/ota-push.sh <ip-esp>` (ESP тянет образ с `http://10.42.0.1:8080/firmware/`)

## Wi-Fi: 2.4 ГГц обязательно

ESP32-S3 умеет только 2.4 ГГц, а Pi сидит на одном радио с AP, поэтому клиент и AP живут
на одном канале. Настройки (NetworkManager):

```bash
nmcli con mod FoxNet  802-11-wireless.band bg 802-11-wireless.channel 6 \
                      802-11-wireless.bssid 5C:02:14:B6:F3:B0   # pin на 2.4-й BSSID роутера
nmcli con mod rover-ap 802-11-wireless.band bg 802-11-wireless.channel 6
```

Проверка: `/usr/sbin/iw dev wlan0 link` → `freq: 2437.0`, `/usr/sbin/iw dev uap0 info` → `channel 6 (2437 MHz)`.
Без pin по BSSID драйвер brcmfmac уходил на 5 ГГц (channel 48) несмотря на `band bg`.

## VNC (уже был в системе)

Работает **wayvnc** (Wayland, сервис `wayvnc`, порт 5900) с PAM-аутентификацией:
логин/пароль — системные (`fox` / 8+ символов), то есть «те же, что по ssh».

- адрес: `100.96.82.65:5900` (tailscale) или `192.168.31.148:5900` (LAN)
- конфиг: `/etc/wayvnc/config` (`enable_auth=true`, `enable_pam=true`, TLS-сертификаты в `/etc/wayvnc/`)
- клиент: любой VNC-viewer с VeNCrypt/RSA-AES (RealVNC Viewer, TigerVNC)
- RealVNC-сервер тоже установлен, но выключен (`vncserver-x11-serviced` disabled) — не нужен

## Сервис на Pi

Пока запускается вручную (`npm run build && npm start`). Когда появится протокол Pi ↔ ESP32-S3
и сервис станет демоном — systemd-юнит в `tools/`.

## Первичная настройка Pi (для справки)

1. `apt install git`, Docker (get.docker.com), `tailscale` (install.sh)
2. `git clone https://github.com/exclusiveLogin/fox-rover.git ~/fox-rover`
3. `docker compose up -d`
4. `tailscale up --hostname foxpi` (или `--auth-key=...`)
5. AP: `uap0.service` (systemd) + NM-профиль `rover-ap` (`wifi.mode ap`, `ipv4.method shared`),
   системные `hostapd`/`dnsmasq` замаскированы — их поднимает NetworkManager

Связанные решения: `docs/adr/0001-stack.md`, `docs/adr/0002-site-dist-in-git.md`.
