# DoD слайса 02 — UDP + fox-s3

слайс: 02
сборка/тесты: `npm test` 5/5, `npm run build` ок, `bash tools/build-firmware.sh esp32s3` → VERSION 0.2.0
оркестратор: `node tools/dod/slice-02.mjs` → ok

сам проверил:
- codec HELLO/TELEM, отброс чужого magic → ок
- leases hostname `fox-s3` и override `FOX_S3_CMD_HOST` → ок
- GET http://127.0.0.1:18102/health → idle
- fake S3 → лог `HELLO from 127.0.0.1 fw=0.2.0` и `TELEM ... n=1`
- в `main.c` нет `:5000`/`pong`
- `devices.json` hostname `fox-s3`
- образ `fox_rover-ota.bin`: строки `fox-s3`, `0.2.0`

live Pi/S3:
- HTTP `http://192.168.31.148:8080/api/device/rover` → online, пока ещё **0.1.2** (новый dist на Pi не выложен)
- SSH `fox@192.168.31.148` → Permission denied
- OTA 0.2.0 не запускал: образа нет на Pi, `git pull` без SSH недоступен

UI: нет

не закрыл сам:
- выкладка dist и `robot/pi` на Pi
- лиз DHCP `fox-s3` после OTA
- LED синий на плате

DoD хоста: закрыт
DoD live: частично (плата в сети, новая прошивка ещё не накатана)
