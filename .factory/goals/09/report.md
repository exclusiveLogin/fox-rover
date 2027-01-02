# DoD слайса 09 — dash и settings F

слайс: 09
сборка/тесты: `npm test` 19/19; site build ok
оркестратор: `node tools/dod/slice-09.mjs` → ok

сам проверил:
- `GET /api/settings` без cookie → 401
- POST expo 0.5 / pan 700, повторный GET те же значения
- UI: dirty → Сохранить, reload expo 20 на месте
- виджеты S3 и CAM на `/settings#ota`
- `/dash` ряды и лог сессии
- скрины: `.factory/goals/09/screens/`

не закрыл сам:
- вкус dash/settings
- live виджеты на Pi `:8080` после выкладки

DoD: частично (хост закрыт, вкус и live ждут)
