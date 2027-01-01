# DoD слайса 01 — каркас Pi

слайс: 01
сборка/тесты: `npm test` 2/2, `npm run build` ок
оркестратор: `node tools/dod/slice-01.mjs` → ok

сам проверил:
- GET http://127.0.0.1:18100/health → `{"ok":true,"service":"fox-rover-pi","state":"idle"}`
- лог: `pi service boot`, `boot→idle`
- `.env` не в git
- GET /nope → 404

live Pi/S3:
- сайт Pi `http://192.168.31.148:8080` жив
- сервис каркаса на Pi `:8100` не выкладывался — `/health` там нет
- nginx `/health` отдаёт HTML лендинга, это не health сервиса

UI: нет, слайс без сайта

не закрыл сам:
- выкладка `robot/pi` на Pi и systemd — следующий шаг после приёмки, по желанию

DoD хоста: закрыт
