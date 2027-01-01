# Развёртывание и обновление

Как устроен комплекс на Pi и что делать, чтобы выкатить изменения.

## Состав

| Часть | Путь | Роль | Сборка |
|---|---|---|---|
| Прошивка | `firmware/esp32s3/` | нижний уровень: моторы, энкодеры, стоп, датчики | `pio run` (ESP-IDF 5.x, PlatformIO) |
| Сервис Pi | `robot/pi/` | мозг: команды, телеметрия, камера | `npm run build` → `dist`, `npm start` |
| Сайт | `site/` | лендинг React+Vite, тема light/dark | `npm run build` → `site/dist` (коммитится в git) |
| Раздача | `deploy/nginx.conf`, `docker-compose.yml` | nginx:1.27-alpine, порт 8080 | `docker compose up -d` |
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
(`./site/dist:/usr/share/nginx/html:ro`), а не запечён в образ: nginx читает файлы с диска,
пересборка образа не нужна.

Нюансы:

| Что менял | Что сделать на Pi |
|---|---|
| только `site/dist` | `git pull` (индекс nginx-кеша обновляется ≤30 с; хочешь сразу — `docker compose exec site nginx -s reload`) |
| `deploy/nginx.conf` | `docker compose restart site` или `docker compose exec site nginx -s reload` |
| `docker-compose.yml` | `docker compose up -d` |
| нужен свежий образ nginx | `docker compose pull && docker compose up -d` |

`docker compose up -d` идемпотентен: если конфиг не менялся, контейнер не пересоздаётся.

## Обновление прошивки

С хоста, по USB:

```bash
cd firmware/esp32s3 && pio run -t upload
```

OTA появится позже (в прошивке пока нет).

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
