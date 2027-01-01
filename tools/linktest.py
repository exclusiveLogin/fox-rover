#!/usr/bin/env python3
"""Сбор статистики качества линка до устройств через AP Pi (uap0).

  sudo python3 tools/linktest.py 600   # секунды; отчёт в /tmp/linktest-<ts>.json
"""
import json
import pathlib
import re
import statistics
import subprocess
import sys
import time
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
LEASES = pathlib.Path("/var/lib/NetworkManager/dnsmasq-uap0.leases")
PING_EVERY = 2.0
SLOW_EVERY = 10.0


def load_devices():
    """id -> {ip, mac} по devices.json + DHCP-лизам (сначала MAC, потом hostname)."""
    cfg = json.loads((REPO / "devices.json").read_text(encoding="utf-8"))
    leases = []
    try:
        for line in LEASES.read_text(encoding="utf-8").splitlines():
            p = line.split()
            if len(p) >= 4:
                leases.append((p[1].lower(), p[2], p[3]))
    except OSError:
        pass
    out = {}
    for d in cfg.get("devices", []):
        mac = (d.get("mac") or "").lower()
        ip = next((ip for lm, ip, _ in leases if lm == mac), None)
        if not ip:
            ip = next((ip for _, ip, lh in leases if lh == d.get("hostname")), None)
        if ip:
            out[d["id"]] = {"ip": ip, "mac": mac}
    return out


def ping(ip):
    t0 = time.monotonic()
    try:
        r = subprocess.run(["ping", "-c", "1", "-W", "1", ip],
                           capture_output=True, text=True, timeout=3)
    except subprocess.TimeoutExpired:
        return None
    if r.returncode != 0:
        return None
    m = re.search(r"time=([\d.]+)", r.stdout)
    return float(m.group(1)) if m else (time.monotonic() - t0) * 1000


def http(ip):
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(f"http://{ip}/api/version", timeout=3) as resp:
            resp.read()
        return round((time.monotonic() - t0) * 1000, 1)
    except Exception:
        return None


def station(mac):
    try:
        r = subprocess.run(["iw", "dev", "uap0", "station", "get", mac],
                           capture_output=True, text=True, timeout=3)
    except Exception:
        return None
    if r.returncode != 0:
        return None
    out = r.stdout

    def g(pat, cast=float):
        m = re.search(pat, out)
        if not m:
            return None
        try:
            return cast(m.group(1))
        except ValueError:
            return None

    return {
        "signal": g(r"signal:\s+(-?\d+)", int),
        "tx_bitrate": g(r"tx bitrate:\s+([\d.]+)"),
        "rx_bitrate": g(r"rx bitrate:\s+([\d.]+)"),
        "tx_packets": g(r"tx packets:\s+(\d+)", int),
        "tx_failed": g(r"tx failed:\s+(\d+)", int),
        "rx_packets": g(r"rx packets:\s+(\d+)", int),
        "connected_time": g(r"connected time:\s+(\d+)", int),
    }


def pct(vals, q):
    if not vals:
        return None
    vals = sorted(vals)
    idx = min(len(vals) - 1, int(round(q * (len(vals) - 1))))
    return round(vals[idx], 1)


def summarize(name, d, dur):
    pings = d["ping"]
    ok = [p for p in pings if p is not None]
    http_ok = [h for h in d["http"] if h is not None]
    st = [s for s in d["station"] if s]
    jitter = None
    if len(ok) > 1:
        jitter = round(statistics.mean(abs(a - b) for a, b in zip(ok, ok[1:])), 1)
    signals = [s["signal"] for s in st if s.get("signal") is not None]
    txb = [s["tx_bitrate"] for s in st if s.get("tx_bitrate")]
    rxb = [s["rx_bitrate"] for s in st if s.get("rx_bitrate")]
    first = next((s for s in st if s.get("tx_failed") is not None), None)
    last = next((s for s in reversed(st) if s.get("tx_failed") is not None), None)
    tx_failed_delta = (last["tx_failed"] - first["tx_failed"]) if (first and last) else None
    tx_pkts_delta = (last["tx_packets"] - first["tx_packets"]) if (first and last) else None

    return {
        "name": name,
        "duration_s": dur,
        "ping": {
            "sent": len(pings),
            "lost": len(pings) - len(ok),
            "loss_pct": round(100 * (len(pings) - len(ok)) / max(1, len(pings)), 1),
            "avg_ms": round(statistics.mean(ok), 1) if ok else None,
            "min_ms": round(min(ok), 1) if ok else None,
            "max_ms": round(max(ok), 1) if ok else None,
            "p95_ms": pct(ok, 0.95),
            "jitter_ms": jitter,
        },
        "http": {
            "requests": len(d["http"]),
            "fails": len(d["http"]) - len(http_ok),
            "avg_ms": round(statistics.mean(http_ok), 1) if http_ok else None,
            "p95_ms": pct(http_ok, 0.95),
        },
        "rf": {
            "signal_avg": round(statistics.mean(signals), 1) if signals else None,
            "signal_min": min(signals) if signals else None,
            "tx_bitrate_avg": round(statistics.mean(txb), 1) if txb else None,
            "rx_bitrate_avg": round(statistics.mean(rxb), 1) if rxb else None,
            "tx_failed_delta": tx_failed_delta,
            "tx_packets_delta": tx_pkts_delta,
            "tx_failed_pct": round(100 * tx_failed_delta / tx_pkts_delta, 1)
            if tx_failed_delta is not None and tx_pkts_delta else None,
            "samples": len(st),
        },
    }


def collect(dur, devices):
    """Сбор: ping каждые 2 с, HTTP и station каждые 10 с."""
    for d in devices.values():
        d.update(ping=[], http=[], station=[])
    t_start = next_ping = next_slow = time.monotonic()
    while time.monotonic() - t_start < dur:
        now = time.monotonic()
        if now >= next_ping:
            for d in devices.values():
                d["ping"].append(ping(d["ip"]))
            next_ping = now + PING_EVERY
        if now >= next_slow:
            for d in devices.values():
                d["http"].append(http(d["ip"]))
                d["station"].append(station(d["mac"]))
            next_slow = now + SLOW_EVERY
        time.sleep(0.2)
    return devices


def ap_events(dur, mac):
    """(connect, disconnect) по MAC из журнала за период."""
    try:
        jr = subprocess.run(["journalctl", "-b", "--since", f"{int(dur) + 5} seconds ago",
                             "--no-pager"], capture_output=True, text=True, timeout=20)
    except Exception:
        return None, None
    return (len(re.findall(rf"AP-STA-CONNECTED {mac}", jr.stdout)),
            len(re.findall(rf"AP-STA-DISCONNECTED {mac}", jr.stdout)))


def main(dur):
    devices = load_devices()
    if not devices:
        print("нет устройств: пустые лизы или devices.json", file=sys.stderr)
        return 1
    collect(dur, devices)

    report = {"duration_s": dur, "devices": {}}
    for name, d in devices.items():
        report["devices"][name] = summarize(name, d, dur)
        connects, disconnects = ap_events(dur, d["mac"])
        report["devices"][name]["ap_connects"] = connects
        report["devices"][name]["ap_disconnects"] = disconnects

    path = f"/tmp/linktest-{time.strftime('%Y%m%d-%H%M%S')}.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print("saved:", path)
    return 0


if __name__ == "__main__":
    sys.exit(main(int(sys.argv[1]) if len(sys.argv) > 1 else 600))
