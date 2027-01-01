#!/usr/bin/env python3
"""Статус ESP32-S3 и запуск OTA для сайта.

Опрашивает /api/version у ESP, сравнивает с VERSION в репозитории, поднимает флаг must_upd.
Отдаёт JSON на /api/esp и принимает POST /api/esp/update (запуск обновления через ESP).

Запускается как systemd-юнит esp-status.service (от root: нужны DHCP-лизы NetworkManager).
"""
from __future__ import annotations

import json
import pathlib
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = pathlib.Path(__file__).resolve().parent.parent
FW_DIST = REPO / "firmware" / "dist" / "esp32s3"
VERSION_FILE = FW_DIST / "VERSION"
OTA_IMAGE = FW_DIST / "fox_rover-ota.bin"
LEASES = pathlib.Path("/var/lib/NetworkManager/dnsmasq-uap0.leases")
ESP_HOSTNAME = "espressif"  # DHCP-хостнейм ESP32 по умолчанию
STATE_FILE = pathlib.Path("/var/lib/fox-rover/esp-status.json")
PORT = 8090
ATTEMPT_TIMEOUT = 150  # секунд на попытку OTA, потом считаем проваленной
CHECK_PERIOD = 600  # период фоновой проверки версий/прошивки, сек (10 минут)

LOCK = threading.Lock()

STATE: dict = {
    "online": False,
    "ip": None,
    "version": None,
    "latest_version": None,
    "up_to_date": None,
    "must_upd": False,
    "partition": None,
    "idf": None,
    "ota_url": None,
    "last_seen": None,
    "firmware": {"available": False, "version": None, "size": None},
    "attempt": None,
    "checked_at": None,
}


# ── персистентность попыток ────────────────────────────────────────────


def load_attempt() -> dict | None:
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8")).get("attempt")
    except Exception:
        return None


def save_attempt(attempt: dict | None) -> None:
    try:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        STATE_FILE.write_text(json.dumps({"attempt": attempt}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


# ── ESP ────────────────────────────────────────────────────────────────


def firmware_info() -> dict:
    """Есть ли готовый образ для OTA + его версия."""
    if not OTA_IMAGE.exists() or not VERSION_FILE.exists():
        return {"available": False, "version": None, "size": None}
    try:
        ver = VERSION_FILE.read_text(encoding="utf-8").strip()
        size = OTA_IMAGE.stat().st_size
        return {"available": size > 0 and bool(ver), "version": ver, "size": size}
    except OSError:
        return {"available": False, "version": None, "size": None}


def esp_ip() -> str | None:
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


def fetch_ota_status(ip: str, timeout: float = 1.5) -> dict | None:
    """Прогресс OTA, который отдаёт сам ESP: /api/ota/status."""
    try:
        with urllib.request.urlopen(f"http://{ip}/api/ota/status", timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        return None


def ota_url_default() -> str:
    return "http://10.42.0.1:8080/firmware/fox_rover-ota.bin"


def build_state(data: dict | None, ip: str | None, fw: dict, attempt: dict | None) -> dict:
    if data:
        latest = fw.get("version")
        version = data.get("version")
        up_to_date = bool(latest) and version == latest
        return {
            "online": True,
            "ip": ip,
            "version": version,
            "latest_version": latest,
            "up_to_date": up_to_date,
            "must_upd": bool(latest) and not up_to_date,
            "partition": data.get("partition"),
            "idf": data.get("idf"),
            "ota_url": data.get("ota_url"),
            "last_seen": now_iso(),
            "firmware": fw,
            "attempt": attempt,
            "checked_at": STATE.get("checked_at"),
        }
    return {
        "online": False,
        "ip": ip,
        "version": STATE.get("version"),
        "latest_version": fw.get("version"),
        "up_to_date": STATE.get("up_to_date"),
        "must_upd": False,
        "partition": STATE.get("partition"),
        "idf": STATE.get("idf"),
        "ota_url": STATE.get("ota_url"),
        "last_seen": STATE.get("last_seen"),
        "firmware": fw,
        "attempt": attempt,
        "checked_at": STATE.get("checked_at"),
    }


def update_attempt(attempt: dict | None, online: bool, version: str | None,
                   ota: dict | None = None) -> dict | None:
    """Двигать попытку: скачивание → «обновление» (ребут) → ok/failed."""
    if not attempt or attempt.get("status") not in ("running", "updating"):
        return attempt

    # пришёл онлайн с целевой версией — успех (для force-обновления тем же образом
    # ждём, пока статус станет «обновление», иначе засчитаем успех ещё до скачивания)
    same_version = version == attempt.get("from_version")
    if (online and version and version == attempt.get("to_version")
            and (attempt.get("status") == "updating" or not same_version)):
        attempt = {**attempt, "status": "ok", "finished_at": now_iso()}
        if attempt.get("progress"):
            attempt["progress"] = {**attempt["progress"], "percent": 100, "phase": 2}
        save_attempt(attempt)
        return attempt

    if time.time() - attempt.get("started_ts", 0) > ATTEMPT_TIMEOUT:
        attempt = {**attempt, "status": "failed", "finished_at": now_iso(),
                   "error": "таймаут: версия на ESP не сменилась"}
        save_attempt(attempt)
        return attempt

    # прогресс от ESP (после ребута счётчик обнуляется — не затираем достигнутый)
    progress = attempt.get("progress")
    if ota:
        fresh = {
            "read": ota.get("read"),
            "total": ota.get("total"),
            "percent": ota.get("percent"),
            "phase": ota.get("phase"),
        }
        if (fresh.get("percent") or -1) > 0 or not progress or (progress.get("percent") or -1) <= 0:
            progress = fresh

    # все байты приняты, либо ESP ушёл на перезагрузку — статус «обновление»
    phase = (ota or {}).get("phase")
    percent = (progress or {}).get("percent")
    done_downloading = phase == 2 or (percent is not None and percent >= 100)
    status = "updating" if (done_downloading or (not online and progress)) else attempt.get("status")

    if progress is not None or status != attempt.get("status"):
        attempt = {**attempt, "progress": progress, "status": status}
        save_attempt(attempt)
    return attempt


def poll_once() -> None:
    ip = esp_ip()
    data = fetch_version(ip) if ip else None
    fw = firmware_info()
    with LOCK:
        attempt = STATE.get("attempt")
        running = bool(attempt and attempt.get("status") in ("running", "updating"))
    ota = fetch_ota_status(ip) if (ip and running) else None
    with LOCK:
        was_online = bool(STATE.get("online"))
        attempt = update_attempt(STATE.get("attempt"), bool(data), (data or {}).get("version"), ota)
        new_state = build_state(data, ip, fw, attempt)
        # ESP только что появился в сети — считаем это полной сверкой
        if data and not was_online:
            new_state["checked_at"] = now_iso()
        STATE.update(new_state)


def poller() -> None:
    while True:
        try:
            poll_once()
        except Exception:
            pass
        with LOCK:
            attempt = STATE.get("attempt")
            active = bool(attempt and attempt.get("status") in ("running", "updating"))
        # во время OTA опрашиваем часто, чтобы видеть прогресс
        time.sleep(0.7 if active else 8)


def check_now() -> None:
    """Полная сверка: перечитать образ/VERSION с диска и опросить ESP."""
    poll_once()
    with LOCK:
        STATE["checked_at"] = now_iso()


def checker() -> None:
    """Фоновая сверка раз в CHECK_PERIOD (10 минут)."""
    while True:
        time.sleep(CHECK_PERIOD)
        try:
            check_now()
        except Exception:
            pass


# ── запуск OTA ─────────────────────────────────────────────────────────


def start_ota(force: bool) -> tuple[int, dict]:
    fw = firmware_info()
    if not fw["available"]:
        return 409, {"error": "нет образа прошивки", "code": "no_firmware"}
    with LOCK:
        ip = STATE.get("ip") or esp_ip()
        online = bool(STATE.get("online"))
        version = STATE.get("version")
        up_to_date = bool(STATE.get("up_to_date"))
        attempt = STATE.get("attempt")
    if not online or not ip:
        return 409, {"error": "ESP не в сети", "code": "esp_offline"}
    if not force and up_to_date:
        return 409, {"error": "уже актуальная версия", "code": "up_to_date"}
    if attempt and attempt.get("status") in ("running", "updating"):
        return 409, {"error": "обновление уже идёт", "code": "in_progress"}

    url = ota_url_default()
    req = urllib.request.Request(f"http://{ip}/api/ota", data=url.encode(), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            r.read()
    except Exception as exc:  # noqa: BLE001
        return 502, {"error": f"ESP не принял команду OTA: {exc}", "code": "ota_reject"}

    attempt = {
        "status": "running",
        "from_version": version,
        "to_version": fw["version"],
        "from_partition": STATE.get("partition"),
        "url": url,
        "started_at": now_iso(),
        "started_ts": time.time(),
        "finished_at": None,
        "force": force,
    }
    with LOCK:
        STATE["attempt"] = attempt
    save_attempt(attempt)
    return 202, {"status": "started", "attempt": attempt}


# ── HTTP ───────────────────────────────────────────────────────────────


class Handler(BaseHTTPRequestHandler):
    def _json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?")[0] not in ("/api/esp", "/api/esp/"):
            self._json(404, {"error": "not found"})
            return
        with LOCK:
            state = dict(STATE)
        self._json(200, state)

    def do_POST(self) -> None:  # noqa: N802
        path, _, query = self.path.partition("?")
        if path in ("/api/esp/check", "/api/esp/check/"):
            try:
                check_now()
            except Exception as exc:  # noqa: BLE001
                self._json(500, {"error": str(exc)})
                return
            with LOCK:
                state = dict(STATE)
            self._json(200, state)
            return
        if path not in ("/api/esp/update", "/api/esp/update/"):
            self._json(404, {"error": "not found"})
            return
        force = "force=1" in query
        code, payload = start_ota(force)
        self._json(code, payload)

    def log_message(self, *args) -> None:
        return


if __name__ == "__main__":
    attempt = load_attempt()
    if attempt:
        STATE["attempt"] = update_attempt(attempt, False, None)
    try:
        check_now()
    except Exception:
        pass
    threading.Thread(target=poller, daemon=True).start()
    threading.Thread(target=checker, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
