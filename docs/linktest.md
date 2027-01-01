# Тест стабильности линка (uap0 → устройства)

`tools/linktest.py` (запускается на Pi, от root — нужен `iw` и журнал) собирает за N секунд:

- ICMP ping каждые 2 с по каждому устройству из `devices.json` (IP берётся из DHCP-лизов по MAC/hostname);
- `GET /api/version` каждые 10 с (доступность HTTP + латентность);
- `iw dev uap0 station get <mac>` каждые 10 с: tx/rx bitrate, tx packets, tx failed, connected time;
- число `AP-STA-CONNECTED` / `AP-STA-DISCONNECTED` по каждому MAC из журнала за период.

Итог — JSON со сводкой (loss%, avg/p95/max RTT, джиттер, avg/p95 HTTP, bitrate avg, `tx_failed` delta и его доля, дисконнекты).

```bash
ssh fox@192.168.31.148
sudo python3 ~/fox-rover/tools/linktest.py 600     # 10 минут
# отчёт: /tmp/linktest-<timestamp>.json
```

## Прогон 2027-01-02, 10 минут

| метрика | ESP32-S3 `rover` | ESP32-CAM `cam` |
|---|---|---|
| ping: отправлено / потеряно | 289 / 1 (**0.3%**) | 289 / 0 (**0.0%**) |
| RTT avg / p95 / max, мс | 66.6 / 207 / 264 | 195 / 214 / 318 |
| джиттер, мс | 73.7 | 26.6 |
| HTTP `/api/version` | 59/59 ok, avg 169 мс | 59/59 ok, avg 205 мс |
| tx bitrate avg, Мбит/с | 60.2 | 70.7 |
| rx bitrate avg, Мбит/с | 22.7 | 57.9 |
| `tx failed` за период | 0 / 1318 (**0.0%**) | 5 / 1317 (**0.4%**) |
| дисконнекты / реконнекты AP | 0 / 0 | 0 / 0 |

Полный отчёт: `docs/reports/linktest-2027-01-02.json`.

Выводы: конфликта между платами нет (нулевые дисконнекты, потери <0.5%). Высокая латентность
(avg 200 мс, p95 ~210 мс) — это Wi-Fi modem sleep на обеих платах плюс общее радио у AP и
клиентского FoxNet; при желании снимается `esp_wifi_set_ps(WIFI_PS_NONE)` в прошивках.
RSSI (`signal`) не собирается: `brcmfmac` в `iw station dump` его не отдаёт.
