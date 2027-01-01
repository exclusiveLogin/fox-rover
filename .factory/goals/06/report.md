# DoD слайса 06 — WS + snapshot

слайс: 06
сборка/тесты: `npm test` 9/9
оркестратор: `node tools/dod/slice-06.mjs` → ok

сам проверил:
- GET `/snapshot`: s3.online, rssi=-55, ip, heap, drive, frame_age, link_guard_trip, pi_uptime
- CAM поля null / online=false — без выдумки
- WS `/ws` первый кадр snapshot
- WS поднимает operator link, `POST /drive` проходит

не в snapshot: uptime S3 (нет в TELEM ver=1), CPU MHz (плата не отдаёт)

live: нет выкладки

DoD хоста: закрыт
