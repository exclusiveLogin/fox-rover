#!/usr/bin/env python3
"""Статус ESP32-S3 для сайта: опрашивает /api/version и сравнивает с VERSION в репо.

Отдаёт JSON на http://0.0.0.0:8090/api/esp (nginx проксирует его как /api/esp).
Запускается как systemd-юнит esp-status.service.
"""
from __future__ import annotations

import json
import pathlib
import re
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = pathlib.Path(__file__).resolve().parent.parent
VERSION_FILE = REPO / "firmware" / "dist" / "esp32s3" / "VERSION"
LEASES = pathlib.Path("/var/lib/NetworkManager/dnsmasq-uap0.leases")
ESP_HOSTNAME = "espressif"  # dhcp-хостнейм ESP32 по умолчанию
PORT = 8090

STATE = {
    "online": False,
    "ip": None,
    "version": None,
    "latest_version": None,
    "up_to_date": None,
    "partition": None,
    "idf": None,
    "ota_url": None,
    "last_seen": None,
}


def latest_version() -> str | None:
    try:
        return VERSION_FILE.read_text(encoding="utf-8").strip() or None
    except OSError:
        return None


def esp_ip() -> str | None:
    """IP из DHCP-лизов по хостнейму; иначе — прошлый известный."""
    try:
        for line in LEASES.read_text(encoding="utf-8").splitlines():
            parts = line.split()
            if len(parts) >= 4 and parts[3] == ESP_HOSTNAME:
                return parts[2]
    except OSError:
        pass
    return STATE.get("ip")


def fetch_version(ip: str, timeout: float = 2.0) -> dict | None:
    try:
        with urllib.request.urlopen(f"http://{ip}/api/version", timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        return None


def poll_once() -> None:
    ip = esp_ip()
    data = fetch_version(ip) if ip else None
    if data:
        latest = latest_version()
        STATE.update(
            online=True,
            ip=ip,
            version=data.get("version"),
            latest_version=latest,
            up_to_date=(latest is None or data.get("version") == latest),
            partition=data.get("partition"),
            idf=data.get("idf"),
            ota_url=data.get("ota_url"),
            last_seen=time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        )
    else:
        STATE.update(online=False, latest_version=latest_version())


def poller() -> None:
    while True:
        poll_once()
        time.sleep(8)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?")[0] not in ("/api/esp", "/api/esp/"):
            self.send_response(404)
            self.end_headers()
            return
        body = json.dumps(STATE).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args) -> None:  # тишина в journal
        return


if __name__ == "__main__":
    threading.Thread(target=poller, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
