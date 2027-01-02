# DoD слайса 03 — L298N

слайс: 03
сборка/тесты: `npm test` 5/5, прошивка 0.2.1 собрана
оркестратор: `node tools/dod/slice-03.mjs` → ok

сам проверил:
- GPIO в `drive.c`: PWM 1/2, DIR 4–7
- POST `/drive` L=400 R=-250 → fake TELEM совпал, flags drive_active
- POST нули + stop_mode=1 → applied 0/0, stopMode=1
- три режима в коде: ход / выбег EN=0 / ручник EN=1 оба IN=0

live Pi/S3:
- плата всё ещё 0.1.2, SSH нет, OTA не делал

UI: нет

не закрыл сам:
- осциллограф GPIO / гусеницы / клеммы IN — `.factory/run/stand.md`

DoD хоста: закрыт
