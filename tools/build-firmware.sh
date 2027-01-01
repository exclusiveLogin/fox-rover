#!/usr/bin/env bash
# Сборка прошивки ESP32-S3 и упаковка артефактов в firmware/dist/esp32s3.
# Запускать на хосте (там, где стоит PlatformIO). Pi забирает готовые bin из git.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FW="$ROOT/firmware/esp32s3"
OUT="$ROOT/firmware/dist/esp32s3"

ESPTOOL="${ESPTOOL:-$HOME/.platformio/packages/tool-esptool/esptool.exe}"
[ -x "$ESPTOOL" ] || ESPTOOL="$HOME/.platformio/packages/tool-esptool/esptool"

cd "$FW"
pio run

B=".pio/build/esp32s3"
mkdir -p "$OUT"

cp "$B/firmware.bin" "$OUT/fox_rover-ota.bin"

# esptool.exe — нативная win-программа: MSYS-путь для -o не понимает
OUT_NATIVE="$OUT"
if command -v cygpath >/dev/null 2>&1; then
  OUT_NATIVE="$(cygpath -w "$OUT")"
fi

"$ESPTOOL" --chip esp32s3 merge_bin \
  -o "$OUT_NATIVE/fox_rover-factory.bin" \
  --flash_mode dio --flash_size 16MB \
  0x0     "$B/bootloader.bin" \
  0x8000  "$B/partitions.bin" \
  0xf000  "$B/ota_data_initial.bin" \
  0x20000 "$B/firmware.bin"

ls -l "$OUT"
VER="$(grep -o 'PROJECT_VER "[^"]*"' "$FW/CMakeLists.txt" | head -1 | cut -d'"' -f2)"
if [ -n "$VER" ]; then
  echo "$VER" > "$OUT/VERSION"
  echo "VERSION=$VER"
fi
echo "OK: firmware/dist/esp32s3 обновлён"
