"""Git-статус репо и метрики хоста Pi для виджета /api/device/pi.

Сигнал обновления Pi — сравнение HEAD с upstream после `git fetch`.
Обновление — только `git pull --ff-only`. Грязное дерево pull не трогает.
"""
from __future__ import annotations

import os
import pathlib
import subprocess
import time

UTIL_MAX = 60
LOG_MAX = 40

_cpu_prev: tuple[int, int] | None = None


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def _repo_user(repo: pathlib.Path) -> str | None:
    try:
        import pwd

        return pwd.getpwuid(repo.stat().st_uid).pw_name
    except Exception:
        return None


def run_git(repo: pathlib.Path, args: list[str], timeout: float = 20.0) -> tuple[int, str, str]:
    """git в репо. От root — от владельца каталога, чтобы не плодить root-файлы."""
    cmd = ["git", "-C", str(repo), *args]
    user = _repo_user(repo)
    if hasattr(os, "geteuid") and os.geteuid() == 0 and user and user != "root":
        cmd = ["runuser", "-u", user, "--", *cmd]
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"}
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 1, "", str(exc)
    return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()


def _short(sha: str | None) -> str | None:
    if not sha:
        return None
    return sha[:7]


def git_snapshot(repo: pathlib.Path, fetch: bool = False) -> dict:
    """Локальный Git: ветка, HEAD, upstream, ahead/behind, dirty."""
    err: str | None = None
    if fetch:
        code, _, fetch_err = run_git(repo, ["fetch", "--quiet", "origin"], timeout=40.0)
        if code != 0:
            err = fetch_err or "git fetch не удался"

    _, branch, _ = run_git(repo, ["rev-parse", "--abbrev-ref", "HEAD"])
    _, head, head_err = run_git(repo, ["rev-parse", "HEAD"])
    _, subject, _ = run_git(repo, ["log", "-1", "--format=%s"])
    _, upstream, _ = run_git(repo, ["rev-parse", "--abbrev-ref", "@{upstream}"])
    remote_sha = None
    ahead = None
    behind = None
    if upstream:
        _, remote_sha, _ = run_git(repo, ["rev-parse", upstream])
        code, counts, _ = run_git(repo, ["rev-list", "--left-right", "--count", f"HEAD...{upstream}"])
        if code == 0 and counts:
            parts = counts.split()
            if len(parts) == 2:
                ahead = int(parts[0])
                behind = int(parts[1])
    _, porcelain, _ = run_git(repo, ["status", "--porcelain"])
    dirty_files = [ln for ln in porcelain.splitlines() if ln.strip()] if porcelain else []

    if not head:
        err = err or head_err or "репозиторий Git недоступен"

    up_to_date = behind == 0 if behind is not None else None
    must_upd = bool(behind and behind > 0)
    return {
        "ok": bool(head),
        "branch": branch or None,
        "commit": head or None,
        "commit_short": _short(head),
        "subject": subject or None,
        "upstream": upstream or None,
        "remote_commit": remote_sha or None,
        "remote_short": _short(remote_sha),
        "ahead": ahead,
        "behind": behind,
        "dirty": bool(dirty_files),
        "dirty_files": len(dirty_files),
        "up_to_date": up_to_date,
        "must_upd": must_upd,
        "error": err,
        "checked_at": now_iso() if fetch or head else None,
    }


def git_pull(repo: pathlib.Path) -> tuple[int, dict]:
    """Подтянуть upstream. Отказ, если дерево грязное или нет ff-only."""
    snap = git_snapshot(repo, fetch=True)
    if snap.get("dirty"):
        return 409, {"error": "рабочее дерево грязное, pull отменён", "code": "dirty", **snap}
    if snap.get("behind") == 0:
        return 409, {"error": "уже актуально", "code": "up_to_date", **snap}
    if not snap.get("upstream"):
        return 409, {"error": "нет upstream", "code": "no_upstream", **snap}
    code, out, err = run_git(repo, ["pull", "--ff-only"], timeout=60.0)
    after = git_snapshot(repo, fetch=False)
    if code != 0:
        return 500, {"error": err or out or "git pull не удался", "code": "pull_failed", **after}
    after["pull_log"] = out or "Already up to date."
    return 200, after


def _read_cpu_pct() -> float | None:
    global _cpu_prev
    try:
        line = pathlib.Path("/proc/stat").read_text(encoding="utf-8").splitlines()[0]
        nums = [int(x) for x in line.split()[1:]]
        idle = nums[3] + (nums[4] if len(nums) > 4 else 0)
        total = sum(nums)
    except Exception:
        return None
    pct = None
    if _cpu_prev:
        di = idle - _cpu_prev[0]
        dt = total - _cpu_prev[1]
        if dt > 0:
            pct = round(100.0 * (1.0 - di / dt), 1)
    _cpu_prev = (idle, total)
    return pct


def _read_mem() -> tuple[float | None, int | None, int | None]:
    try:
        info: dict[str, int] = {}
        for line in pathlib.Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
            key, raw = line.split(":", 1)
            info[key] = int(raw.strip().split()[0])
        total = info.get("MemTotal")
        avail = info.get("MemAvailable")
        if not total:
            return None, None, None
        used = total - (avail or 0)
        return round(100.0 * used / total, 1), used, total
    except Exception:
        return None, None, None


def _read_disk_pct(path: pathlib.Path) -> float | None:
    try:
        st = os.statvfs(str(path))
        total = st.f_blocks * st.f_frsize
        free = st.f_bavail * st.f_frsize
        if total <= 0:
            return None
        return round(100.0 * (1.0 - free / total), 1)
    except Exception:
        return None


def _read_temp_c() -> float | None:
    try:
        raw = pathlib.Path("/sys/class/thermal/thermal_zone0/temp").read_text(encoding="utf-8")
        return round(int(raw.strip()) / 1000.0, 1)
    except Exception:
        return None


def _read_load1() -> float | None:
    try:
        return float(pathlib.Path("/proc/loadavg").read_text(encoding="utf-8").split()[0])
    except Exception:
        return None


def host_metrics(repo: pathlib.Path) -> dict:
    """CPU/RAM/диск/температура. Нет файла — поле null, без выдумки."""
    mem_pct, mem_used, mem_total = _read_mem()
    return {
        "cpu_pct": _read_cpu_pct(),
        "mem_pct": mem_pct,
        "mem_used_kb": mem_used,
        "mem_total_kb": mem_total,
        "disk_pct": _read_disk_pct(repo),
        "temp_c": _read_temp_c(),
        "load1": _read_load1(),
    }


def push_sample(buf: list, sample: dict, limit: int = UTIL_MAX) -> list:
    buf.append(sample)
    if len(buf) > limit:
        del buf[:-limit]
    return buf


def push_log(buf: list, text: str, limit: int = LOG_MAX) -> list:
    buf.append({"at": now_iso(), "text": text})
    if len(buf) > limit:
        del buf[:-limit]
    return buf
