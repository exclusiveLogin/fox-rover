# DoD слайса 15 — GameSir / Gamepad API

слайс: 15
сборка/тесты: padMap ok; `npm test` 23/23; site build ok
оркестратор: `node tools/dod/slice-15.mjs` → ok

сам проверил:
- unit: deadzone, dual/single, пустые оси
- пульт без HID открывается
- эмуляция Gamepad: статус «пад», оси Y 0.90 / X 0.40
- скрины: `.factory/goals/15/screens/`

не закрыл сам:
- спарить живой GameSir и проехать

DoD: частично (хост закрыт, живой пад ждёт)
