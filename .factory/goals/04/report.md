# DoD слайса 04 — link guard

слайс: 04
сборка/тесты: `npm test` 6/6, прошивка 0.2.2
оркестратор: `node tools/dod/slice-04.mjs` → ok

сам проверил:
- `/link up` + DRIVE 300/300
- `/link down` → FSM `link_lost`, стики 0 за 62 мс
- выбег → ручник за 2049 мс, `link_guard_trip`
- S3: таймеры 500/2000 с boot, ESTOP, KEEPALIVE кормит guard

live: плата 0.1.2, SSH нет

DoD хоста: закрыт
