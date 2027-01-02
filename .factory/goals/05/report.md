# DoD слайса 05 — Drive / микшер

слайс: 05
сборка/тесты: `npm test` 8/8
оркестратор: `node tools/dod/slice-05.mjs` → ok

сам проверил:
- `POST /drive {x:0,y:1}` → left=right=1000, fake TELEM совпал
- jog left → L=400 R=0
- stop → нули
- demo start, estop рвёт, повторный drive закрыт gate
- лог `applied`, `demo start`, `estop`

live: нет выкладки на Pi

DoD хоста: закрыт
