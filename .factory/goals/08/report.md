# DoD слайса 08 — пульт F

слайс: 08
сборка/тесты: `npm test` 18/18; `site` build ок
оркестратор: `node tools/dod/slice-08.mjs` → ok

сам проверил:
- login → `/pult`, шапка Пульт/Дашборд/Настройки/О проекте
- без `must_upd` чипа OTA нет; после fake must_upd чип и «Обновить»
- старт стрима, фото, LED, PAN 30°, один стик, STOP, Estop
- dual стики, масштаб 100%, OSD поля с тире где нет платы
- Playwright desktop/mobile, light/dark
- скрины: `.factory/goals/08/screens/`

UI: preview `http://127.0.0.1:4173/pult` (оркестратор гасит; для вкуса — `FOX_DOD_KEEP=1`)

live:
- CAM OTA 0.1.1→0.2.0 скачала 100%, плата вернулась на **0.1.1** (откат слота)
- `robot/pi` на Pi ещё не поднят: Node ставится

не закрыл сам:
- вкус пульта
- живой стрим — CAM откатилась с 0.2.0
- механика хода

DoD: частично (хост закрыт, live CAM/Pi ждут)
