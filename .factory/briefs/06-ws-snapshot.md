# Бриф 06 — WS `/ws` + snapshot OSD

Цель: живой TELEM клиенту; snapshot закрывает таблицу OSD, насколько поля уже есть.
Зависит от 05. Канон: `docs/sdd/ui-parity.md` OSD, `docs/plan.md` слайс 06.

## Границы

Pi: `presentation/ws`, HTTP snapshot, поля из TELEM/HELLO/discovery.
CAM/stream/LED камеры — пустые или «нет связи», без слайса 11.
Сайт пульта не делать (08). Keepalive привязать к живому WS.

## Приёмка

`tools/dod/slice-06`: WS клиент, snapshot vs таблица. Нет пульта — норма.
