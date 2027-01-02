#!/usr/bin/env node
/**
 * DoD слайса 06: GET /snapshot и WS /ws, поля OSD.
 * Запуск: node tools/dod/slice-06.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const require = createRequire(resolve(pi, 'package.json'));
const { WebSocket } = require('ws');

const httpPort = 18106;
const telemPort = 18206;
const cmdPort = 18306;
const host = '127.0.0.1';

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} → ${r.status}`);
}

function kill(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  } else child.kill('SIGTERM');
}

async function waitHealth() {
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    try {
      const body = await (await fetch(`http://${host}:${httpPort}/health`)).json();
      if (body?.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('health timeout');
}

function checkSnap(snap) {
  const need = [
    snap?.s3?.rssi !== undefined,
    snap?.s3?.ip !== undefined,
    snap?.s3?.heap_kb !== undefined,
    snap?.s3?.uptime_s !== undefined,
    snap?.cam?.online === false,
    snap?.drive?.left !== undefined,
    snap?.drive?.right !== undefined,
    snap?.drive?.stop_mode !== undefined,
    snap?.frame_age_ms !== undefined,
    snap?.link_guard_trip !== undefined,
    snap?.pi_uptime_s !== undefined,
  ];
  if (need.some((x) => !x)) throw new Error(`snapshot неполный: ${JSON.stringify(snap)}`);
}

async function main() {
  run('npm', ['install', '--include=dev'], pi);
  run('npm', ['test'], pi);
  run('npm', ['run', 'build'], pi);

  const piChild = spawn(process.execPath, ['dist/index.js'], {
    cwd: pi,
    env: {
      ...process.env,
      FOX_PI_HTTP_HOST: host,
      FOX_PI_HTTP_PORT: String(httpPort),
      FOX_UDP_TELEM_PORT: String(telemPort),
      FOX_UDP_CMD_PORT: String(cmdPort),
      FOX_S3_CMD_HOST: host,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  piChild.stdout.on('data', (b) => {
    log += b.toString();
  });
  piChild.stderr.on('data', (b) => {
    log += b.toString();
  });

  let fake;
  let ws;
  try {
    await waitHealth();
    const cookie = await loginLocal(`http://${host}:${httpPort}`);
    fake = spawn(process.execPath, [resolve(root, 'tools/dod/fake-s3.mjs')], {
      cwd: root,
      env: {
        ...process.env,
        FOX_UDP_TELEM_PORT: String(telemPort),
        FOX_UDP_CMD_PORT: String(cmdPort),
        FOX_FAKE_S3_PI: host,
        FOX_FAKE_GUARD: '1',
      },
      stdio: 'ignore',
    });

    const t0 = Date.now();
    let snap = null;
    while (Date.now() - t0 < 4000) {
      snap = await (await fetch(`http://${host}:${httpPort}/snapshot`)).json();
      if (snap?.s3?.online) break;
      await new Promise((r) => setTimeout(r, 80));
    }
    checkSnap(snap);
    if (snap.s3.rssi !== -55) throw new Error(`rssi=${snap.s3.rssi}`);

    const wsSnap = await new Promise((resolveP, reject) => {
      ws = new WebSocket(`ws://${host}:${httpPort}/ws`, { headers: { cookie } });
      const timer = setTimeout(() => reject(new Error('ws timeout')), 4000);
      ws.on('message', (data) => {
        clearTimeout(timer);
        resolveP(JSON.parse(String(data)));
      });
      ws.on('error', reject);
    });
    checkSnap(wsSnap);

    await fetch(`http://${host}:${httpPort}/drive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ x: 0, y: 0.5 }),
    });

    console.log(JSON.stringify({ ok: true, snap, ws: { state: wsSnap.state, s3: wsSnap.s3 }, log: log.trim() }, null, 2));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`${msg}\n--- log ---\n${log}`);
  } finally {
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    kill(fake);
    kill(piChild);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
