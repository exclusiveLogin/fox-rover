# robot — мозг на Raspberry Pi

Node.js (TypeScript, сборка через `tsc`), без ROS 2 на старте.

- `pi/` — сервис: приём телеметрии от ESP32-S3, команды, камера, зрение
- Протокол Pi ↔ ESP32-S3 — в `docs/sdd/`
- ROS 2 — отложено до лидара/IMU/SLAM, см. `docs/adr/`
