# Бриф 04 — link guard + `link_lost`

Цель: тишина линка безопасна без живого пульта.
Канон: ADR 0015, 0017, `docs/sdd/fsm-policy.md`.
Зависит от 03.

## Границы

S3: таймеры 500/2000 мс с boot, ESTOP, `link_guard_trip`.
Pi: FSM `link_lost`, policy стики 0 / ручник.
WS ещё нет (06): обрыв моделируем прекращением keepalive/DRIVE.
Не трогать: сайт, CAM, микшер XY.

## Приёмка

`tools/dod/slice-04`: тайминги в логе. Live WS — после 06, хвост в `stand.md`.
