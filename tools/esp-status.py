#!/usr/bin/env python3
"""Статус устройств fox-rover, OTA плат и Git-сигнал Pi для сайта.

Список железок — `devices.json` в корне репо: id, имя, chip, чем опознать
(MAC и/или DHCP-хостнейм), каталог образа и имя OTA-бинаря.
Для каждого устройства опрашивает `/api/version`, сравнивает с `VERSION`,
поднимает флаг `must_upd` и ведёт попытку обновления.

Pi в реестр OTA не входит: `/api/device/pi` сравнивает HEAD с upstream Git.

Эндпоинты (порт 8090, nginx проксирует через /api/...):
  GET  /api/devices                  список устройств со статусами (Pi + платы)
  GET  /api/device/<id>              статус одного
  POST /api/device/<id>/update       OTA платы или git pull Pi (?force=1 — OTA)
  POST /api/device/<id>/check        сверка версий / git fetch
  GET  /api/esp, POST /api/esp/update, POST /api/esp/check
                                     совместимость: то же для устройства id=rover

Запускается как systemd-юнит esp-status.service (от root: нужны DHCP-лизы NetworkManager).
"""
from __future__ import annotations

import json
import pathlib
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from pi_host import git_pull, git_snapshot, host_metrics, push_log, push_sample

REPO = pathlib.Path(__file__).resolve().parent.parent
DEVICES_CFG = REPO / "devices.json"
LEASES = pathlib.Path("/var/lib/NetworkManager/dnsmasq-uap0.leases")
STATE_DIR = pathlib.Path("/var/lib/fox-rover")
PORT = 8090
ATTEMPT_TIMEOUT = 150  # секунд на попытку OTA, потом считаем проваленной
CHECK_PERIOD = 600  # период фоновой сверки версий/прошивок, сек (10 минут)
DEFAULT_DEVICE = "rover"  # к нему привязаны эндпоинты /api/esp*
PI_ID = "pi"
BRAIN = "http://127.0.0.1:8100"

LOCK = threading.Lock()

# кольца утилизации и журнал событий на устройство
UTIL: dict[str, list] = {}
LOGS: dict[str, list] = {}
PI_STATE: dict = {}


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


# ── конфиг устройств ───────────────────────────────────────────────────


def load_config() -> dict:
    try:
        return json.loads(DEVICES_CFG.read_text(encoding="utf-8"))
    except Exception:
        return {"ota_base": "http://10.42.0.1:8080/firmware", "devices": []}


def load_devices() -> list[dict]:
    return list(load_config().get("devices") or [])


def ota_base() -> str:
    return load_config().get("ota_base", "http://10.42.0.1:8080/firmware").rstrip("/")


def empty_state() -> dict:
    return {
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


# ── персистентность попыток (на устройство) ────────────────────────────


def state_file(dev_id: str) -> pathlib.Path:
    return STATE_DIR / f"{dev_id}.json"


def load_attempt(dev_id: str) -> dict | None:
    try:
        return json.loads(state_file(dev_id).read_text(encoding="utf-8")).get("attempt")
    except Exception:
        return None


def save_attempt(dev_id: str, attempt: dict | None) -> None:
    try:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
        state_file(dev_id).write_text(
            json.dumps({"attempt": attempt}, ensure_ascii=False), encoding="utf-8"
        )
    except Exception:
        pass


# ── DHCP-лизы: кто где ─────────────────────────────────────────────────


def read_leases() -> list[tuple[str, str, str]]:
    """(mac, ip, hostname) из лиза dnsmasq."""
    out: list[tuple[str, str, str]] = []
    try:
        for line in LEASES.read_text(encoding="utf-8").splitlines():
            p = line.split()
            if len(p) >= 4:
                out.append((p[1].lower(), p[2], p[3]))
    except OSError:
        pass
    return out


def device_ip(dev: dict, leases: list[tuple[str, str, str]], prev_ip: str | None) -> str | None:
    """Сначала по MAC, потом по хостнейму, иначе — прошлый известный IP."""
    mac = (dev.get("mac") or "").lower()
    host = dev.get("hostname")
    if mac:
        for lm, ip, _ in leases:
            if lm == mac:
                return ip
    if host:
        for _, ip, lh in leases:
            if lh == host:
                return ip
    return prev_ip


# ── HTTP к устройству ──────────────────────────────────────────────────


def fetch_json(url: str, timeout: float = 2.0) -> dict | None:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        return None


def fetch_version(ip: str) -> dict | None:
    return fetch_json(f"http://{ip}/api/version")


def fetch_ota_status(ip: str) -> dict | None:
    """Прогресс OTA, который отдаёт само устройство: /api/ota/status."""
    return fetch_json(f"http://{ip}/api/ota/status", timeout=1.5)


def firmware_info(dev: dict) -> dict:
    dist = REPO / dev["dist"]
    image = dist / dev["ota_bin"]
    ver_file = dist / "VERSION"
    if not image.exists() or not ver_file.exists():
        return {"available": False, "version": None, "size": None}
    try:
        ver = ver_file.read_text(encoding="utf-8").strip()
        size = image.stat().st_size
        return {"available": size > 0 and bool(ver), "version": ver, "size": size}
    except OSError:
        return {"available": False, "version": None, "size": None}


def ota_url(dev: dict) -> str:
    return f"{ota_base()}/{dev['chip']}/{dev['ota_bin']}"


# ── состояние устройства ───────────────────────────────────────────────


class Device:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.id = cfg["id"]
        self.state = empty_state()
        attempt = load_attempt(self.id)
        if attempt:
            self.state["attempt"] = update_attempt(self, attempt, False, None)

    @property
    def name(self) -> str:
        return self.cfg.get("name") or self.id

    def build_state(self, data: dict | None, ip: str | None, fw: dict,
                    attempt: dict | None) -> dict:
        s = self.state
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
                "checked_at": s.get("checked_at"),
            }
        return {
            "online": False,
            "ip": ip,
            "version": s.get("version"),
            "latest_version": fw.get("version"),
            "up_to_date": s.get("up_to_date"),
            "must_upd": False,
            "partition": s.get("partition"),
            "idf": s.get("idf"),
            "ota_url": s.get("ota_url"),
            "last_seen": s.get("last_seen"),
            "firmware": fw,
            "attempt": attempt,
            "checked_at": s.get("checked_at"),
        }

    def snapshot(self) -> dict:
        return {
            "id": self.id,
            "kind": "ota",
            "name": self.name,
            "chip": self.cfg.get("chip"),
            "desc": self.cfg.get("desc"),
            "role": self.cfg.get("role"),
            "hostname": self.cfg.get("hostname"),
            "util": list(UTIL.get(self.id) or []),
            "log": list(LOGS.get(self.id) or []),
            **{k: v for k, v in self.state.items()},
        }


def update_attempt(dev: Device, attempt: dict | None, online: bool, version: str | None,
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
        save_attempt(dev.id, attempt)
        return attempt

    if time.time() - attempt.get("started_ts", 0) > ATTEMPT_TIMEOUT:
        attempt = {**attempt, "status": "failed", "finished_at": now_iso(),
                   "error": "таймаут: версия на устройстве не сменилась"}
        save_attempt(dev.id, attempt)
        return attempt

    # прогресс от устройства (после ребута счётчик обнуляется — не затираем достигнутый)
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

    # все байты приняты, либо устройство ушло на перезагрузку — статус «обновление»
    phase = (ota or {}).get("phase")
    percent = (progress or {}).get("percent")
    done_downloading = phase == 2 or (percent is not None and percent >= 100)
    status = "updating" if (done_downloading or (not online and progress)) else attempt.get("status")

    if progress is not None or status != attempt.get("status"):
        attempt = {**attempt, "progress": progress, "status": status}
        save_attempt(dev.id, attempt)
    return attempt


def brain_snapshot() -> dict | None:
    return fetch_json(f"{BRAIN}/snapshot", timeout=1.5)


def attach_live(dev: Device, snap: dict | None) -> None:
    """Живые поля из snapshot мозга: RSSI/heap S3, LED/клиенты CAM. Нет данных — null."""
    if dev.id == "rover":
        s3 = (snap or {}).get("s3") or {}
        dev.state["rssi"] = s3.get("rssi")
        dev.state["heap_kb"] = s3.get("heap_kb")
        sample = {"t": int(time.time()), "heap_kb": s3.get("heap_kb"), "rssi": s3.get("rssi")}
    elif dev.id == "cam":
        cam = (snap or {}).get("cam") or {}
        dev.state["rssi"] = cam.get("rssi")
        dev.state["led"] = cam.get("led")
        dev.state["stream_clients"] = cam.get("stream_clients")
        sample = {"t": int(time.time()), "heap_kb": None, "rssi": cam.get("rssi")}
    else:
        sample = {"t": int(time.time()), "heap_kb": None, "rssi": None}
    push_sample(UTIL.setdefault(dev.id, []), sample)


def poll_device(dev: Device, leases: list[tuple[str, str, str]], snap: dict | None = None) -> None:
    ip = device_ip(dev.cfg, leases, dev.state.get("ip"))
    data = fetch_version(ip) if ip else None
    fw = firmware_info(dev.cfg)
    running = bool(dev.state.get("attempt")
                   and dev.state["attempt"].get("status") in ("running", "updating"))
    ota = fetch_ota_status(ip) if (ip and running) else None

    was_online = bool(dev.state.get("online"))
    attempt = update_attempt(dev, dev.state.get("attempt"), bool(data),
                             (data or {}).get("version"), ota)
    new_state = dev.build_state(data, ip, fw, attempt)
    if data and not was_online:
        new_state["checked_at"] = now_iso()
        push_log(LOGS.setdefault(dev.id, []), f"онлайн {ip} · {data.get('version')}")
    if was_online and not data:
        push_log(LOGS.setdefault(dev.id, []), "пропал из сети")
    prev_attempt = (dev.state.get("attempt") or {}).get("status")
    new_attempt = (attempt or {}).get("status")
    if new_attempt and new_attempt != prev_attempt:
        push_log(
            LOGS.setdefault(dev.id, []),
            f"OTA {attempt.get('from_version')} → {attempt.get('to_version')} · {new_attempt}",
        )
    dev.state.update(new_state)
    attach_live(dev, snap if snap is not None else brain_snapshot())


def pi_desc() -> dict:
    return {
        "id": PI_ID,
        "kind": "git",
        "name": "Raspberry Pi 3B+ · голова",
        "chip": None,
        "role": "голова",
        "hostname": "foxpi",
        "desc": "Raspberry Pi 3B+: мозг Node.js :8100, nginx :8080, точка fox-rover, Git pull.",
    }


def refresh_pi(fetch: bool = False) -> dict:
    """Собрать статус Pi: Git, метрики хоста, живость мозга."""
    git = git_snapshot(REPO, fetch=fetch)
    host = host_metrics(REPO)
    health = fetch_json(f"{BRAIN}/health", timeout=1.2)
    snap = brain_snapshot()
    brain_online = bool(health)
    sample = {
        "t": int(time.time()),
        "cpu_pct": host.get("cpu_pct"),
        "mem_pct": host.get("mem_pct"),
        "heap_kb": (snap or {}).get("pi_heap_kb"),
    }
    with LOCK:
        push_sample(UTIL.setdefault(PI_ID, []), sample)
        prev_must = bool(PI_STATE.get("must_upd"))
        prev_head = PI_STATE.get("commit")
        prev_checked = PI_STATE.get("checked_at")
        prev_attempt = PI_STATE.get("attempt")
        PI_STATE.clear()
        PI_STATE.update(pi_desc())
        PI_STATE.update(
            {
                "online": True,
                "brain_online": brain_online,
                "ip": "10.42.0.1",
                "version": git.get("commit_short"),
                "latest_version": git.get("remote_short"),
                "up_to_date": git.get("up_to_date"),
                "must_upd": bool(git.get("must_upd")),
                "branch": git.get("branch"),
                "commit": git.get("commit"),
                "subject": git.get("subject"),
                "upstream": git.get("upstream"),
                "ahead": git.get("ahead"),
                "behind": git.get("behind"),
                "dirty": git.get("dirty"),
                "dirty_files": git.get("dirty_files"),
                "git_error": git.get("error"),
                "checked_at": now_iso() if fetch else prev_checked,
                "host": host,
                "brain": {
                    "online": brain_online,
                    "uptime_s": (snap or {}).get("pi_uptime_s"),
                    "heap_kb": (snap or {}).get("pi_heap_kb"),
                    "state": (snap or {}).get("state"),
                },
                "attempt": prev_attempt,
                "util": list(UTIL.get(PI_ID) or []),
                "log": list(LOGS.get(PI_ID) or []),
            }
        )
        if fetch:
            behind = git.get("behind")
            push_log(
                LOGS.setdefault(PI_ID, []),
                f"fetch {git.get('commit_short')} vs {git.get('remote_short')} · behind {behind}",
            )
            PI_STATE["log"] = list(LOGS.get(PI_ID) or [])
        elif git.get("must_upd") and not prev_must:
            push_log(LOGS.setdefault(PI_ID, []), f"есть коммиты на {git.get('upstream')}")
            PI_STATE["log"] = list(LOGS.get(PI_ID) or [])
        if prev_head and git.get("commit") and git.get("commit") != prev_head:
            push_log(LOGS.setdefault(PI_ID, []), f"HEAD {git.get('commit_short')} · {git.get('subject')}")
            PI_STATE["log"] = list(LOGS.get(PI_ID) or [])
        PI_STATE["util"] = list(UTIL.get(PI_ID) or [])
        return dict(PI_STATE)


def start_pi_update() -> tuple[int, dict]:
    code, payload = git_pull(REPO)
    with LOCK:
        attempt = {
            "status": "ok" if code == 200 else "failed",
            "from_version": PI_STATE.get("version"),
            "to_version": payload.get("commit_short") or payload.get("remote_short"),
            "started_at": now_iso(),
            "finished_at": now_iso(),
            "error": None if code == 200 else payload.get("error"),
        }
        PI_STATE["attempt"] = attempt
        push_log(
            LOGS.setdefault(PI_ID, []),
            "git pull --ff-only · "
            + ("ok " + str(payload.get("commit_short")) if code == 200 else str(payload.get("error"))),
        )
    state = refresh_pi(fetch=False)
    state["attempt"] = attempt
    if code != 200:
        return code, {"error": payload.get("error"), "code": payload.get("code"), **state}
    return 200, state


def check_devices(targets: list[str] | None = None) -> None:
    """Полная сверка: перечитать devices.json, образы/VERSION с диска и опросить железки."""
    leases = read_leases()
    snap = brain_snapshot()
    for cfg in load_devices():
        if targets and cfg["id"] not in targets:
            continue
        dev = DEVICES.get(cfg["id"]) or Device(cfg)
        with LOCK:
            DEVICES[cfg["id"]] = dev
            dev.cfg = cfg
        poll_device(dev, leases, snap)
        with LOCK:
            dev.state["checked_at"] = now_iso()
            push_log(LOGS.setdefault(dev.id, []), f"сверка · {dev.state.get('version') or 'нет версии'}")


def poller() -> None:
    while True:
        try:
            snap = brain_snapshot()
            refresh_pi(fetch=False)
            for cfg in load_devices():
                dev = DEVICES.get(cfg["id"])
                if dev is None:
                    check_devices([cfg["id"]])
                    continue
                with LOCK:
                    dev.cfg = cfg
                poll_device(dev, read_leases(), snap)
        except Exception:
            pass

        active = False
        with LOCK:
            for dev in DEVICES.values():
                a = dev.state.get("attempt") or {}
                if a.get("status") in ("running", "updating"):
                    active = True
                    break
        # во время OTA опрашиваем часто, чтобы видеть прогресс
        time.sleep(0.7 if active else 8)


def checker() -> None:
    """Фоновая сверка раз в CHECK_PERIOD (10 минут)."""
    while True:
        time.sleep(CHECK_PERIOD)
        try:
            check_devices()
            refresh_pi(fetch=True)
        except Exception:
            pass


# ── запуск OTA ─────────────────────────────────────────────────────────


def start_ota(dev: Device, force: bool) -> tuple[int, dict]:
    fw = firmware_info(dev.cfg)
    if not fw["available"]:
        return 409, {"error": "нет образа прошивки", "code": "no_firmware"}
    with LOCK:
        ip = dev.state.get("ip")
        online = bool(dev.state.get("online"))
        version = dev.state.get("version")
        up_to_date = bool(dev.state.get("up_to_date"))
        attempt = dev.state.get("attempt")
    if not online or not ip:
        return 409, {"error": "устройство не в сети", "code": "esp_offline"}
    if not force and up_to_date:
        return 409, {"error": "уже актуальная версия", "code": "up_to_date"}
    if attempt and attempt.get("status") in ("running", "updating"):
        return 409, {"error": "обновление уже идёт", "code": "in_progress"}

    url = ota_url(dev.cfg)
    req = urllib.request.Request(f"http://{ip}/api/ota", data=url.encode(), method="POST")
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            r.read()
    except Exception as exc:  # noqa: BLE001
        return 502, {"error": f"устройство не приняло команду OTA: {exc}", "code": "ota_reject"}

    attempt = {
        "status": "running",
        "from_version": version,
        "to_version": fw["version"],
        "from_partition": dev.state.get("partition"),
        "url": url,
        "started_at": now_iso(),
        "started_ts": time.time(),
        "finished_at": None,
        "force": force,
    }
    with LOCK:
        dev.state["attempt"] = attempt
    save_attempt(dev.id, attempt)
    return 202, {"status": "started", "attempt": attempt}


# ── HTTP ───────────────────────────────────────────────────────────────

DEVICES: dict[str, Device] = {}


def get_device(dev_id: str) -> Device | None:
    with LOCK:
        if dev_id in DEVICES:
            return DEVICES[dev_id]
    for cfg in load_devices():
        if cfg["id"] == dev_id:
            dev = Device(cfg)
            with LOCK:
                DEVICES[dev_id] = dev
            return dev
    return None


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
        path = self.path.split("?")[0].rstrip("/")
        if path == "/api/devices":
            with LOCK:
                pi = dict(PI_STATE) if PI_STATE else None
                boards = [d.snapshot() for d in DEVICES.values()]
            if not pi:
                pi = refresh_pi(fetch=False)
            self._json(200, {"devices": [pi, *boards]})
            return
        if path == f"/api/device/{PI_ID}":
            with LOCK:
                payload = dict(PI_STATE) if PI_STATE else None
            if not payload:
                payload = refresh_pi(fetch=False)
            self._json(200, payload)
            return
        if path in ("/api/esp", ""):
            dev = get_device(DEFAULT_DEVICE)
            if not dev:
                self._json(404, {"error": "устройство не описано в devices.json"})
                return
            with LOCK:
                self._json(200, dev.snapshot())
            return
        if path.startswith("/api/device/"):
            dev = get_device(path.split("/")[3])
            if not dev:
                self._json(404, {"error": "no such device", "code": "no_device"})
                return
            with LOCK:
                self._json(200, dev.snapshot())
            return
        self._json(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        path, _, query = self.path.partition("?")
        path = path.rstrip("/")
        force = "force=1" in query

        # совместимость со старыми адресами
        if path == "/api/esp/check":
            path = f"/api/device/{DEFAULT_DEVICE}/check"
        elif path == "/api/esp/update":
            path = f"/api/device/{DEFAULT_DEVICE}/update"

        if path.startswith("/api/device/"):
            parts = path.split("/")
            if len(parts) == 5 and parts[4] in ("update", "check"):
                if parts[3] == PI_ID:
                    try:
                        if parts[4] == "check":
                            self._json(200, refresh_pi(fetch=True))
                            return
                        code, payload = start_pi_update()
                        self._json(code, payload)
                    except Exception as exc:  # noqa: BLE001
                        self._json(500, {"error": str(exc)})
                    return
                dev = get_device(parts[3])
                if not dev:
                    self._json(404, {"error": "no such device", "code": "no_device"})
                    return
                if parts[4] == "check":
                    try:
                        check_devices([dev.id])
                    except Exception as exc:  # noqa: BLE001
                        self._json(500, {"error": str(exc)})
                        return
                    with LOCK:
                        self._json(200, dev.snapshot())
                    return
                code, payload = start_ota(dev, force)
                self._json(code, payload)
                return
        self._json(404, {"error": "not found"})

    def log_message(self, *args) -> None:
        return


if __name__ == "__main__":
    try:
        check_devices()
    except Exception:
        pass
    try:
        refresh_pi(fetch=False)
    except Exception:
        pass
    threading.Thread(target=poller, daemon=True).start()
    threading.Thread(target=checker, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
