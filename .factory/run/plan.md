# Заход: мозг 02–06 до HITL

Дата старта: 2027-01-02.
База: `origin/main` после merge PR #22 (слайс 01).
Канон нарезки: `docs/plan.md`. DoD: `docs/sdd/dod.md`.

## Решение пользователя

- Гнать цепочку **02 → 03 → 04 → 05 → 06**.
- Стенд гусениц на 03 **не стоп**: проверка осциллографом позже.
- Коммит и PR **по слайсам**.
- Весь ход захода вести в `.factory/`: план, доступ, чат, брифы, отчёты.

## Объём

| Слайс | Ветка | Результат |
|---|---|---|
| 02 | `feat/udp-fox-s3-02` | UDP `ver=1`, hostname `fox-s3`, LED статуса, HELLO/TELEM |
| 03 | `feat/s3-l298n-03` | GPIO 1/2/4–7, L298N, ход / выбег / ручник |
| 04 | `feat/link-guard-04` | тишина 500 мс → стики 0; 2000 мс → ручник если выбег |
| 05 | `feat/pi-drive-05` | микшер, deadzone, expo, лимиты, jog, demo, keepalive |
| 06 | `feat/ws-snapshot-06` | WS `/ws` + snapshot полей OSD |

Следующий слайс стартует от ветки предыдущего, пока PR не влит в `main`. PR стеком: база = предыдущая ветка, после merge — `main`.

## Не входит

- 07 login/ABOUT, R07
- 08 пульт, 09 dash/settings
- 10 PAN, 11 CAM, 12 CV
- 13 IBT-2

## HITL после 06

Вкус UI и глаза: 07, 10, 11.
Хвост стенда копится в `.factory/run/stand.md`.
Код 02–06 закрыт на хосте; live выкладка ждёт SSH/`git pull` на Pi.

## Ритуал слайса

1. Бриф `.factory/briefs/`
2. Код только этого слайса
3. Тесты + `tools/dod/slice-XX`
4. Отчёт `.factory/goals/<слайс>/report.md`
5. Коммит + PR
6. Запись в `.factory/run/chat.md` и `.factory/run/status.md`
