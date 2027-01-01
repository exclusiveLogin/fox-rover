# 0006 — CQRS и Clean Architecture на Pi

## Контекст

`robot/pi` сейчас заглушка. Пульт, WS, UDP, I2C, камера и лог быстро смешаются в одном `index.ts`,
как HTTP+drive+CV смешались в rover-esp32. Полный DDD для этого объёма избыточен.

## Решение

На Pi: CQRS + Clean Architecture.

- Command: Drive, SetStopMode, Estop, SetServo, session/auth.
- Query: snapshot, лог, настройки.
- Слои: presentation → application → domain ← infrastructure.
- Домен не знает UDP, WS, I2C, nginx.
- Верхний `app/` только собирает зависимости.
- FSM: event → gate → guard → policy (ADR 0017). Link guard — один из сторожей.

На S3 — тонкие модули C без церемонии CA. Порт драйвера гусениц обязателен.
Link guard на S3 смотрит keepalive Pi.

## Последствия

- Новая фича = handler + порт, без правок транспорта «по месту».
- Тесты микшера и safety гоняются без сокетов.
- Больше файлов, чем в заглушке; для Pi 3B+ это не стоимость рантайма.
