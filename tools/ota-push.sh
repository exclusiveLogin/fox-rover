#!/usr/bin/env bash
# Отправить ESP32-S3 команду на OTA: он сам скачает образ с Pi (nginx :8080).
#
# Использование (на Pi):
#   tools/ota-push.sh <ip-esp> [url-образа]
# Пример:
#   tools/ota-push.sh 10.42.0.50
#   tools/ota-push.sh 10.42.0.50 http://10.42.0.1:8080/firmware/fox_rover-ota.bin
set -euo pipefail

HOST="${1:?ip ESP32-S3}"
URL="${2:-http://10.42.0.1:8080/firmware/fox_rover-ota.bin}"

echo "версия до: $(curl -s --max-time 5 "http://$HOST/api/version" || echo 'нет ответа')"
curl -sS --max-time 10 -X POST "http://$HOST/api/ota" --data "$URL"
echo
echo "ESP скачивает $URL и перезагрузится; через ~15 с проверь: curl http://$HOST/api/version"
