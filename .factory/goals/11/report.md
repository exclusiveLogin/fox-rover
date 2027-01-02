# DoD слайса 11 — CAM глаза

слайс: 11
сборка/тесты: `npm test` 18/18; прошивка `esp32cam` 0.2.0
оркестратор: `node tools/dod/slice-11.mjs` → ok

сам проверил:
- `GET /cam/photo` без cookie → 401
- fake CAM: JPEG, `POST /cam/led {"on":true}`, MJPEG `/cam/stream`
- snapshot.cam.online=true, ip=127.0.0.1
- dist `firmware/dist/esp32cam` VERSION 0.2.0, OTA ~1.13 МБ (слот 1.25 МБ)
- live CAM `10.42.0.167` `/api/version` → **0.1.1**, `/photo` → 404
- live S3 уже 0.2.4; Pi `~/fox-rover` на `aaf2c50`; `:8100` не слушает

не закрыл сам:
- картинка с живой CAM — плата ещё 0.1.1, глаз нет
- выкладка `robot/pi` + nginx `/cam/` + OTA CAM 0.2.0
- вкус стрима глазами

DoD: частично (хост закрыт, live CAM ждёт OTA)
