#!/bin/sh
# Вахта: uap0 (виртуальный AP поверх wlan0) + профиль rover-ap.
# Нужна, потому что при пересоздании wlan0 драйвером brcmfmac uap0 исчезает,
# а uap0.service (oneshot + RemainAfterExit) сам не перезапускается.
set -u
changed=0
if ! /usr/sbin/iw dev uap0 info >/dev/null 2>&1; then
    /usr/sbin/iw dev wlan0 interface add uap0 type __ap >/dev/null 2>&1 && changed=1
    /usr/sbin/ip link set uap0 up >/dev/null 2>&1
    sleep 1
fi
if ! /usr/bin/nmcli -t -f DEVICE,STATE dev | grep -q '^uap0:connected'; then
    /usr/bin/nmcli con up rover-ap >/dev/null 2>&1 && changed=1
fi
[ "$changed" = 1 ] && echo "uap0-watch: restored uap0/rover-ap at $(date -Iseconds)"
exit 0
