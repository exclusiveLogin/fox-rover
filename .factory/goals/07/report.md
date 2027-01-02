# DoD слайса 07 — login + ABOUT

слайс: 07
сборка/тесты: `npm test` 15/15
оркестратор: `node tools/dod/slice-07.mjs` → ok
повтор 03–06 с cookie: ok

сам проверил:
- localhost trusted, одна кнопка «Войти» → `/pult`
- `X-Forwarded-For: 10.42.0.20` → форма; неверный пароль → «Не удалось войти»
- Tailscale `100.96.82.65` → trusted
- `POST /drive` без cookie → 401
- ABOUT без сессии: kitsune, stats, карточки, стек, создатель
- `/` и `/pult` без сессии → `/login`; с сессией `/` → `/pult`
- Playwright: desktop/mobile, light/dark
- DoD 03–06 после замка сессии зелёные

UI: preview `http://127.0.0.1:4173/login`, Pi `http://127.0.0.1:18107`
скрины: `.factory/goals/07/screens/`

live Pi/S3: HTTP `:8080` жив, это старый dist; `/api/session` отдаёт HTML. SSH нет.

не закрыл сам:
- вкус UI
- выкладка `site/dist` + `robot/pi` + nginx на Pi
- форма с телефона в AP `10.42.0.0/24`

DoD: частично (хост закрыт, live и вкус ждут)
