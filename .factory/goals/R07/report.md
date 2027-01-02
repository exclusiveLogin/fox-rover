# DoD слайса R07 — плавность login и ABOUT

слайс: R07
сборка/тесты: site build ok, функции 07 без изменений
оркестратор: `node tools/dod/slice-r07.mjs` → ok

сам проверил:
- тот же сценарий: trusted login, ABOUT, тема, mobile
- `POST /drive` без cookie → 401
- rise-in, easing, focus, мягче хвосты ABOUT
- `prefers-reduced-motion` глушит новое движение
- скрины до/после: `.factory/goals/R07/screens/`

UI: `http://127.0.0.1:4173/login`, `/about`

не закрыл сам:
- вкус плавности

DoD: частично (хост закрыт, вкус ждёт)
