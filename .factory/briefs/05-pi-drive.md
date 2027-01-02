# Бриф 05 — Drive, микшер, keepalive

Цель: curl XY → left/right; jog и demo через safety.
Зависит от 04. Канон: `docs/plan.md` слайс 05, ADR 0007.

## Границы

Pi: mixer, deadzone, expo, лимиты, Drive/Stop/Estop/StopMode/Jog/Demo, keepalive 250 мс.
HTTP для curl. WS — слайс 06; до него keepalive держит активная drive-сессия / явный флаг, чтобы 04 не обнулял ход.
Не трогать: сайт, CAM, PCA.

## Приёмка

`tools/dod/slice-05`: curl, лог applied, demo рвётся estop.
