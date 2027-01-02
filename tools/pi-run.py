#!/usr/bin/env python3
"""Запуск команд на Pi по SSH через paramiko (пароль из локального конфига).

Конфиг (не в репо): ~/.fox-rover-pi.json
    {"host": "192.168.31.148", "user": "fox", "pass": "..."}
или переменные окружения FOXPI_HOST / FOXPI_USER / FOXPI_PASS.

Примеры:
    python tools/pi-run.py "uptime"
    python tools/pi-run.py --sudo "python3 ~/fox-rover/tools/cpuperf.py 600"
    python tools/pi-run.py --timeout 700 --sudo "python3 tools/linktest.py 600"
    python tools/pi-run.py --put out.json /tmp/out.json "cat /tmp/out.json | head"
"""
import argparse
import json
import os
import pathlib
import sys

CONFIG = pathlib.Path.home() / ".fox-rover-pi.json"


def load_cfg():
    cfg = {}
    if CONFIG.exists():
        try:
            cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
        except Exception as exc:
            print(f"не читается {CONFIG}: {exc}", file=sys.stderr)
    host = os.environ.get("FOXPI_HOST") or cfg.get("host")
    user = os.environ.get("FOXPI_USER") or cfg.get("user")
    pw = os.environ.get("FOXPI_PASS") or cfg.get("pass")
    if not (host and user and pw):
        print("нет доступа: заполни ~/.fox-rover-pi.json или FOXPI_HOST/FOXPI_USER/FOXPI_PASS",
              file=sys.stderr)
        sys.exit(2)
    return host, user, pw


def main():
    ap = argparse.ArgumentParser(description="SSH-раннер для Pi (paramiko)")
    ap.add_argument("command", help="команда на Pi")
    ap.add_argument("--sudo", action="store_true", help="выполнить через sudo -S")
    ap.add_argument("--timeout", type=int, default=120, help="таймаут, сек (по умолчанию 120)")
    ap.add_argument("--port", type=int, default=22)
    ap.add_argument("--put", nargs=2, action="append", metavar=("LOCAL", "REMOTE"),
                    help="сначала залить файл на Pi (можно несколько раз)")
    args = ap.parse_args()

    import paramiko

    host, user, pw = load_cfg()
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(host, port=args.port, username=user, password=pw,
                   timeout=20, look_for_keys=False, allow_agent=False)
    try:
        if args.put:
            sftp = client.open_sftp()
            for local, remote in args.put:
                sftp.put(local, remote)
                print(f"put {local} -> {remote}")
            sftp.close()

        cmd = args.command
        if args.sudo:
            cmd = f"echo {pw} | sudo -S -k {cmd}"
        _, stdout, stderr = client.exec_command(cmd, timeout=args.timeout)
        out = stdout.read().decode(errors="replace")
        err = stderr.read().decode(errors="replace")
        sys.stdout.write(out)
        if err.strip():
            sys.stderr.write(err)
        sys.exit(stdout.channel.recv_exit_status())
    finally:
        client.close()


if __name__ == "__main__":
    main()
