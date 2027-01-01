# pi — сервис Raspberry Pi

Node.js + TypeScript, сборка `tsc` в `dist/`.

```
npm install --include=dev
npm run build
npm test
npm start
```

Проверка из корня репо: `node tools/dod/slice-01.mjs`, `node tools/dod/slice-02.mjs`.


`--include=dev` обязателен: на хосте глобально `npm omit=dev`, без него `typescript` не ставится.

Слайс 02–05: UDP, `POST /drive {x,y}` через микшер, jog/demo/estop, keepalive.

Конфиг — `.env` (образец `.env.example`). Архитектура — `docs/sdd/hld.md`, ADR 0006.
