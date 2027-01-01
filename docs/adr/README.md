# ADR — принятые решения

Формат: `NNNN-kratkoe-nazvanie.md`

```
# NNNN — Название

## Контекст
## Решение
## Последствия
```

## Реестр

| № | Решение | Статус |
|---|---------|--------|
| 0001 | Стек уровней: TS на Pi, ESP-IDF на S3, ROS 2 отложена | accepted |
| 0002 | Собранный `site/dist` коммитится в git | accepted |
| 0003 | Образы прошивки в git, OTA раздаёт nginx на Pi | accepted |
| 0004 | Роли: Pi голова, S3 спинной мозг, ESP-CAM глаза | accepted |
| 0005 | UDP Pi↔S3: бинарные кадры, порты 42001/42002 | accepted |
| 0006 | CQRS и Clean Architecture на Pi | accepted |
| 0007 | Микшер XY → left/right на Pi | accepted |
| 0008 | L298N: ход / выбег / ручник, GPIO S3 | accepted |
| 0009 | Телеметрия клиенту через WebSocket | accepted |
| 0010 | UI: стиль fox-rover, пульт, дашборды, CV | accepted |
| 0011 | ESP-CAM: MJPEG через nginx Pi | accepted |
| 0012 | PCA9685 на I2C Pi, сервы не на S3 и не на CAM | accepted |
| 0013 | Лог: RAM-кольцо и временный файл сессии | accepted |
| 0014 | Доступ к пульту: Tailscale и сама Pi без пароля, иначе env | accepted |
| 0015 | Link guard: событие тишины keepalive, не сам ручник | accepted |
| 0016 | ESP-CAM: OTA-заготовка уже в репо, глаза дописываем в слайсе 11 | accepted |
| 0017 | FSM: event, gate, guard, policy, lock | accepted |
| 0018 | DHCP hostname: `fox-s3` и `fox-cam` | accepted |
| 0019 | LED: клиент есть — фонарик/зелёный, иначе статус по приоритету | accepted |
| 0020 | Лидары 360 и линейный: приём на Pi, TypeScript | accepted |
| 0021 | GameSir в браузере по BT, карта вводов, страница назначений | accepted |
| 0022 | Паритет функций пульта rover-esp32 | accepted |
| 0023 | Login, ABOUT, виджеты и OTA в шапке | accepted |
| 0024 | Редизайн UI отдельным треком и коммитом | accepted |
