#!/usr/bin/env bash
# Первичная прошивка ESP32-S3 с Raspberry Pi по serial (esptool из venv).
# Пишет склеенный образ fox_rover-factory.bin целиком с адреса 0x0.
#
# Использование (на Pi):
#   tools/flash-from-pi.sh [/dev/serial0] [путь-к-образу]
set -euo pipefail

ROOT="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.."
PORT="${1:-/dev/serial0}"
IMG="${2:-$ROOT/firmware/dist/esp32s3/fox_rover-factory.bin}"
ESPTOOL="${ESPTOOL:-$HOME/.venvs/esptool/bin/esptool}"

[ -x "$ESPTOOL" ] || { echo "нет esptool: python3 -m venv ~/.venvs/esptool && ~/.venvs/esptool/bin/pip install esptool" >&2; exit 1; }
[ -f "$IMG" ] || { echo "нет образа: $IMG" >&2; exit 1; }

echo "прошиваю $IMG -> $PORT"
"$ESPTOOL" --chip esp32s3 --port "$PORT" --baud 460800 \
  write_flash --flash_mode dio --flash_size 16MB 0x0 "$IMG"
echo "OK. Проверка: tools/ota-push.sh <ip-esp> (версия по GET /api/version)"
