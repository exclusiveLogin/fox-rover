# DoD слайса R08 — плавность пульта

слайс: R08
сборка/тесты: site build ok, функции 08 без изменений
оркестратор: `node tools/dod/slice-r08.mjs` → ok

сам проверил:
- тот же сценарий: login → пульт, чип OTA, тема, mobile
- `POST /drive` без cookie → 401
- rise-in блоков, hover стика, появление выпадашки OTA
- `prefers-reduced-motion` глушит новое движение
- скрины до/после: `.factory/goals/R08/screens/`

не закрыл сам:
- вкус плавности

DoD: частично (хост закрыт, вкус ждёт)
