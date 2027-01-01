# fox-rover

Монорепа софта ровера: ESP32-S3 (низкий уровень) + Raspberry Pi 3 / 3B+ (верхний уровень).

```
firmware/esp32s3/   прошивка контроллера: приводы, питание, аварийный стоп, датчики
robot/pi/           сервис на Pi: Node.js + TypeScript, камера, связь, зрение
site/               лендинг-заглушка (React + Vite), dist коммитится
deploy/             nginx.conf для раздачи site/dist
docker-compose.yml  сайт на :8080 (nginx:alpine)
docs/               SDD, RFC, ADR, железо
tools/              хостовые скрипты
.factory/           брифы и отчёты завода
```

## Быстрый старт

```
# прошивка ESP32-S3
cd firmware/esp32s3 && pio run -t upload && pio device monitor

# сервис Pi
cd robot/pi && npm install --include=dev && npm run build && npm start

# лендинг: сборка (на хосте) и раздача на Pi/докере
cd site && npm install --include=dev && npm run build
docker compose up -d        # http://<host>:8080
```

Стек и обоснование: `docs/adr/0001-stack.md`.
