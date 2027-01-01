#!/usr/bin/env bash
# Сборка прошивки и упаковка артефактов в firmware/dist/<chip>.
# Запускать на хосте (там, где стоит PlatformIO). Pi забирает готовые bin из git.
#
#   tools/build-firmware.sh [esp32s3|esp32cam]
#
set -euo pipefail

TARGET="${1:-esp32s3}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

case "$TARGET" in
  esp32s3)
    PROJECT="$ROOT/firmware/esp32s3"
    OUT="$ROOT/firmware/dist/esp32s3"
    PIO_ENV="esp32s3"
    CHIP="esp32s3"
    OTA_NAME="fox_rover-ota.bin"
    FACTORY_NAME="fox_rover-factory.bin"
    FLASH_SIZE="16MB"
    BOOT_OFFSET="0x0"
    PART_OFFSET="0x8000"
    OTADATA_OFFSET="0xf000"
    APP_OFFSET="0x20000"
    ;;
  esp32cam)
    PROJECT="$ROOT/firmware/esp32cam"
    OUT="$ROOT/firmware/dist/esp32cam"
    PIO_ENV="esp32cam"
    CHIP="esp32"
    OTA_NAME="fox_rover_cam-ota.bin"
    FACTORY_NAME="fox_rover_cam-factory.bin"
    FLASH_SIZE="4MB"
    BOOT_OFFSET="0x1000"
    PART_OFFSET="0x8000"
    OTADATA_OFFSET="0xd000"
    APP_OFFSET="0x10000"
    ;;
  *)
    echo "неизвестная цель: $TARGET (ожидается esp32s3|esp32cam)" >&2
    exit 2
    ;;
esac

ESPTOOL="${ESPTOOL:-$HOME/.platformio/packages/tool-esptool/esptool.exe}"
[ -x "$ESPTOOL" ] || ESPTOOL="$HOME/.platformio/packages/tool-esptool/esptool"

cd "$PROJECT"
pio run -e "$PIO_ENV"

B=".pio/build/$PIO_ENV"
mkdir -p "$OUT"

cp "$B/firmware.bin" "$OUT/$OTA_NAME"

# esptool.exe — нативная win-программа: MSYS-путь для -o не понимает
OUT_NATIVE="$OUT"
if command -v cygpath >/dev/null 2>&1; then
  OUT_NATIVE="$(cygpath -w "$OUT")"
fi

"$ESPTOOL" --chip "$CHIP" merge_bin \
  -o "$OUT_NATIVE/$FACTORY_NAME" \
  --flash_mode dio --flash_size "$FLASH_SIZE" \
  "$BOOT_OFFSET"    "$B/bootloader.bin" \
  "$PART_OFFSET"    "$B/partitions.bin" \
  "$OTADATA_OFFSET" "$B/ota_data_initial.bin" \
  "$APP_OFFSET"     "$B/firmware.bin"

ls -l "$OUT"
VER="$(grep -o 'PROJECT_VER "[^"]*"' "$PROJECT/CMakeLists.txt" | head -1 | cut -d'"' -f2)"
if [ -n "$VER" ]; then
  echo "$VER" > "$OUT/VERSION"
  echo "VERSION=$VER"
fi
echo "OK: firmware/dist/$TARGET обновлён"
