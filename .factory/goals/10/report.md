# DoD слайса 10 — PCA9685 / PAN

слайс: 10
сборка/тесты: `npm test` 18/18
оркестратор: `node tools/dod/slice-10.mjs` → ok

сам проверил:
- `POST /pan` без cookie → 401
- home 90°, fake I2C на хосте
- 90→0 speed 200 ≈ 220 мс; 0→180 speed 700 ≈ 713 мс
- snapshot.pan.deg=180

live Pi: SSH через `tools/pi-run.py` есть
- `/dev/i2c-2`, `i2cdetect` нет, python3-smbus есть
- скан: `0x37 0x3a 0x50–0x57`, адреса `0x40` нет
- `robot/pi` на `:8100` не запущен

не закрыл сам:
- серва глазами — PCA `0x40` на шине нет
- выкладка `robot/pi` + nginx `/pan`

DoD: частично (хост закрыт, серва ждёт плату)
