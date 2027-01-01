#!/usr/bin/env python3
"""CPU/thermal performance test для Pi (3B+): idle → нагрузка 4 ядра → остывание.

  sudo python3 tools/cpuperf.py 600      # секунды (по умолчанию 600)
  отчёт: /tmp/cpuperf-<timestamp>.json
"""
import json
import multiprocessing as mp
import os
import pathlib
import statistics
import subprocess
import sys
import time
import hashlib

FREQ_FILES = [pathlib.Path(f"/sys/devices/system/cpu/cpu{i}/cpufreq/scaling_cur_freq") for i in range(4)]
THROTTLE_BITS = {
    0: "under-voltage сейчас",
    1: "arm frequency capped сейчас",
    2: "throttled сейчас",
    3: "soft temp limit сейчас",
    16: "under-voltage была",
    17: "arm frequency capped была",
    18: "throttling был",
    19: "soft temp limit была",
}
SAMPLE_EVERY = 5.0
CHUNK = b"fox-rover" * 131072  # 1 МБ


def read_stat():
    """(busy_total, {core: busy}) по /proc/stat."""
    out = {}
    try:
        for line in pathlib.Path("/proc/stat").read_text().splitlines():
            if not line.startswith("cpu"):
                continue
            p = line.split()
            if p[0] == "cpu":
                continue
            core = int(p[0][3:])
            vals = list(map(int, p[1:]))
            idle = vals[3] + vals[4]  # idle + iowait
            total = sum(vals)
            out[core] = (total, idle)
    except Exception:
        pass
    return out


def cpu_busy_pct(prev, cur):
    """% занятости по каждому ядру между двумя сэмплами."""
    res = {}
    for core, (t1, i1) in cur.items():
        if core not in prev:
            continue
        t0, i0 = prev[core]
        dt = t1 - t0
        if dt <= 0:
            continue
        di = i1 - i0
        res[core] = round(100.0 * (dt - di) / dt, 1)
    return res


def read_freq_mhz():
    vals = []
    for f in FREQ_FILES:
        try:
            vals.append(int(f.read_text().strip()) / 1000.0)
        except Exception:
            pass
    return vals


def read_temp():
    try:
        r = subprocess.run(["vcgencmd", "measure_temp"], capture_output=True, text=True, timeout=5)
        s = r.stdout.strip().split("=")[1].split("'")[0]
        return float(s)
    except Exception:
        return None


def read_throttled():
    try:
        r = subprocess.run(["vcgencmd", "get_throttled"], capture_output=True, text=True, timeout=5)
        return int(r.stdout.strip().split("=")[1], 16)
    except Exception:
        return None


def decode_throttled(mask):
    if mask is None:
        return []
    return [THROTTLE_BITS[b] for b in sorted(THROTTLE_BITS) if mask & (1 << b)]


def read_mem_avail_mb():
    try:
        for line in pathlib.Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return round(int(line.split()[1]) / 1024.0, 1)
    except Exception:
        pass
    return None


def read_load1():
    try:
        return float(pathlib.Path("/proc/loadavg").read_text().split()[0])
    except Exception:
        return None


def cpu_worker(stop, counter):
    """Грузит ядро sha256-хешированием 1-МБ блоков, считает блоки."""
    buf = CHUNK
    local = 0
    while not stop.value:
        hashlib.sha256(buf).digest()
        local += 1
        if local >= 8:
            with counter.get_lock():
                counter.value += local
            local = 0
    if local:
        with counter.get_lock():
            counter.value += local


def sample(prev_stat, prev_ops, t_prev):
    stat = read_stat()
    busy = cpu_busy_pct(prev_stat, stat) if prev_stat else {}
    freqs = read_freq_mhz()
    with OPS.get_lock():
        ops = OPS.value
    dt = max(1e-6, time.monotonic() - t_prev)
    return {
        "t": round(time.time() - T0, 1),
        "cpu_pct": round(statistics.mean(busy.values()), 1) if busy else None,
        "cpu_per_core": busy,
        "load1": read_load1(),
        "freq_mhz_avg": round(statistics.mean(freqs), 1) if freqs else None,
        "temp_c": read_temp(),
        "throttled": read_throttled(),
        "mem_avail_mb": read_mem_avail_mb(),
        "ops_per_s": round((ops - prev_ops) / dt, 1),
    }, stat, ops


def phases(dur):
    """(idle, load, cooldown) — idle и cooldown по ~10%, остальное нагрузка."""
    if dur < 60:
        return 5, max(10, dur - 10), 5
    edge = max(30, int(dur * 0.1))
    return edge, dur - 2 * edge, edge


def aggregate(samples):
    if not samples:
        return {}
    def col(key):
        return [s[key] for s in samples if s.get(key) is not None]

    def avg(key):
        v = col(key)
        return round(statistics.mean(v), 1) if v else None

    ops = col("ops_per_s")
    freqs = col("freq_mhz_avg")
    temps = col("temp_c")
    cpus = col("cpu_pct")
    return {
        "samples": len(samples),
        "cpu_pct_avg": avg("cpu_pct"),
        "cpu_pct_min": round(min(cpus), 1) if cpus else None,
        "cpu_pct_max": round(max(cpus), 1) if cpus else None,
        "load1_avg": avg("load1"),
        "freq_mhz_avg": avg("freq_mhz_avg"),
        "freq_mhz_min": round(min(freqs), 1) if freqs else None,
        "temp_c_avg": avg("temp_c"),
        "temp_c_max": round(max(temps), 1) if temps else None,
        "mem_avail_min_mb": min(col("mem_avail_mb")) if col("mem_avail_mb") else None,
        "ops_per_s_avg": avg("ops_per_s"),
        "ops_per_s_max": round(max(ops), 1) if ops else None,
        "throttled_any": sorted({d for s in samples for d in decode_throttled(s.get("throttled"))}),
    }


def main(dur):
    global OPS, T0
    idle_s, load_s, cool_s = phases(dur)
    n_workers = os.cpu_count() or 4
    OPS = mp.Value("Q", 0)
    stop = mp.Value("b", 0)
    workers = [mp.Process(target=cpu_worker, args=(stop, OPS), daemon=True) for _ in range(n_workers)]

    T0 = time.time()
    samples = {"idle": [], "load": [], "cooldown": []}

    def run_phase(name, seconds, with_load):
        if with_load:
            for w in workers:
                w.start()
        prev_stat = read_stat()
        with OPS.get_lock():
            prev_ops = OPS.value
        t_prev = time.monotonic()
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            time.sleep(SAMPLE_EVERY)
            s, prev_stat, prev_ops = sample(prev_stat, prev_ops, t_prev)
            t_prev = time.monotonic()
            s["phase"] = name
            samples[name].append(s)
        if with_load:
            stop.value = 1
            for w in workers:
                w.join(timeout=5)
                if w.is_alive():
                    w.terminate()

    print(f"cpuperf: idle {idle_s}s -> load {load_s}s x{n_workers} -> cooldown {cool_s}s", flush=True)
    run_phase("idle", idle_s, False)
    run_phase("load", load_s, True)
    run_phase("cooldown", cool_s, False)

    report = {
        "duration_s": dur,
        "workers": n_workers,
        "phases_s": {"idle": idle_s, "load": load_s, "cooldown": cool_s},
        "host": {
            "model": pathlib.Path("/proc/device-tree/model").read_text().strip("\x00")
            if pathlib.Path("/proc/device-tree/model").exists() else None,
            "kernel": os.uname().release,
        },
        "summary": {name: aggregate(s) for name, s in samples.items()},
        "samples": samples,
    }
    path = f"/tmp/cpuperf-{time.strftime('%Y%m%d-%H%M%S')}.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps({"summary": report["summary"], "host": report["host"]}, ensure_ascii=False, indent=2))
    print("saved:", path)
    return 0


if __name__ == "__main__":
    sys.exit(main(int(sys.argv[1]) if len(sys.argv) > 1 else 600))
