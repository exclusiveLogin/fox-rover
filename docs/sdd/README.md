# SDD — спецификация системы

- `hld.md` — роли узлов, слои, привод, камера, лог, доступ.
- `protocol-pi-s3.md` — бинарный UDP Pi ↔ ESP32-S3 (порты 42001/42002).
- `esp-cam.md` — контракт ESP-CAM: MJPEG, фото, подсветка, OTA.
- `fsm-policy.md` — FSM, gate, guard, policy, lock.
- `lidar.md` — лидары 360 и линейный на Pi, TS.
- `input-map.md` — карта кнопок/тумблеров и GameSir.
- `ui-parity.md` — полный объём функций пульта rover-esp32.
- `site-shell.md` — login, ABOUT, шапка, виджеты OTA.
- `dod.md` — закрытие слайса: самопроверка, оркестраторы, скрины, хвост пользователю.

Железо и пины: `docs/hardware/README.md`.
Решения: `docs/adr/` (в т.ч. 0015 link guard, 0017 FSM/policy, 0018 hostname, 0019 LED, 0020 лидары, 0021 геймпад, 0022 паритет UI, 0023 login/ABOUT/OTA, 0024 редизайн отдельным треком). Нарезка работ: `docs/plan.md`. Флот без присмотра: `docs/plan-fleet.md`. DoD: `docs/sdd/dod.md`.
