# tools

Хостовые скрипты: прошивка ESP32-S3, выкатка на Pi, диагностика.
Каждая команда — из README конкретного скрипта, без зашитых путей.
DoD слайсов: `tools/dod/README.md`.

- `fox-rover-api.service` — systemd-юнит мозга Pi (`node dist/index.js`, :8100); без него сайт отдаёт 502 на `/api/*`.
- `pi-run.py` — запуск команд на Pi по SSH через paramiko; креды берёт из
  `~/.fox-rover-pi.json` (в репо не хранится) или `FOXPI_HOST` / `FOXPI_USER` / `FOXPI_PASS`.
  Примеры: `python tools/pi-run.py "uptime"`, `python tools/pi-run.py --sudo "python3 ~/fox-rover/tools/cpuperf.py 600"`.
