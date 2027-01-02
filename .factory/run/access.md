# Доступ стенда

Снимок после выкладки `8bbf7eb`.

## Pi

| Канал | Адрес | Статус |
|---|---|---|
| HTTP LAN | `http://192.168.31.148:8080` | жив |
| HTTP Tailscale | `http://100.96.82.65:8080` | жив, trusted |
| SSH | `fox@192.168.31.148` | `tools/pi-run.py` |
| `robot/pi` `:8100` | health ok, boot idle | main `8bbf7eb` |

## Платы в AP

| id | hostname | IP | версия | online |
|---|---|---|---|---|
| rover (S3) | `fox-s3` | `10.42.0.24` | 0.2.4 | да |
| cam | `fox-cam` | `10.42.0.167` | 0.2.1 | да, кадр почти чёрный |

I2C: `/dev/i2c-2`, PCA `0x40` нет. Лидаров USB нет.
