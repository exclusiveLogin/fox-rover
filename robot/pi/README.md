# pi — сервис Raspberry Pi

Node.js + TypeScript, сборка `tsc` в `dist/`.

```
npm install --include=dev
npm run build
npm start
```

`--include=dev` обязателен: на хосте глобально `npm omit=dev`, без него `typescript` не ставится.

Дальше: транспорт к ESP32-S3, приём телеметрии, команды, камера/зрение.

Конфиг — `.env` (образец `.env.example`). Архитектура — `docs/sdd/hld.md`, ADR 0006.
