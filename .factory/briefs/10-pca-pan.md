# Бриф 10 — PCA9685 / PAN

Цель: I2C `0x40`, канал 0, команда `{deg, speed}`, скорость меняет время хода.
Канон: ADR 0012, `docs/sdd/ui-parity.md` P1–P3, hardware PCA.

Не трогать: пульт 08, settings 09, CAM, двери/люки.

Приёмка: без шины — фейк; `POST /pan` без сессии 401; угол и скорость в snapshot.
