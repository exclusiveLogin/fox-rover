# Бриф 02 — UDP `ver=1`, `fox-s3`, LED статуса

Цель: боевой канал Pi ↔ S3 без хода гусениц.
Канон: `docs/sdd/protocol-pi-s3.md`, ADR 0005, 0018, 0019.

## Границы

Трогать: `robot/pi`, `firmware/esp32s3`, `firmware/dist/esp32s3`, `devices.json`, доки discovery/LED/deploy, `tools/dod/slice-02`.
Не трогать: сайт, CAM, nginx `/cam/`, GPIO моторов, WS, микшер.

## Сделать

- кадры FX little-endian, порты 42001/42002
- S3: hostname `fox-s3`, HELLO при старте, TELEM 20 Гц, снять `:5000`
- LED: нет линка красный; линк без клиента синий; клиент зелёный; жёлтый пульс на валидный кадр
- Pi: слушать TELEM, лог HELLO, discovery hostname / `FOX_S3_CMD_HOST`
- `devices.json` hostname `fox-s3`
- версия прошивки `0.2.0`, dist в том же PR

## Приёмка

Host: codec-тесты, fake S3, HELLO+TELEM в логе Pi, hostname в образе, `:5000` нет.
Live: `/api/version` S3 если плата в сети. Лиз и LED — в `stand.md`, если SSH/глаз недоступны.
