# ESP32-S3 firmware

Нижний уровень ровера: приводы, энкодеры, питание, аварийный стоп, датчики.
Роль в системе — исполняет команды от Pi, отдаёт телеметрию.

- Стек: ESP-IDF 5.x (C), сборка через PlatformIO (`framework = espidf`)
- Сборка: `pio run`
- Прошивка: `pio run -t upload && pio device monitor`
- Точка входа — `main/main.c`; компоненты по мере роста — `components/`
- Конфиг — `sdkconfig.defaults` (таргет esp32s3, плата/PSRAM уточнить)

`idf.py` тоже работает (CMakeLists на месте), но канон — `pio run`.
