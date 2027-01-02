# Бриф 11 — CAM глаза

Цель: дописать к 0.1.0 MJPEG `:81`, `/photo`, `/led`, `/api/client`; nginx/Pi `/cam/*`.
Канон: `docs/sdd/esp-cam.md`, ADR 0011, 0016, 0019.

Не трогать: CV 12, пульт 08, сервы.

Приёмка: сборка `esp32cam`, fake CAM + прокси, live `/api/version`; стрим если плата отвечает.
