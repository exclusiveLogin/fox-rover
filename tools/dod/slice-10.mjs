#!/usr/bin/env node
/**
 * DoD слайса 10: POST /pan, скорость меняет время, фейк шины без I2C.
 * Запуск: node tools/dod/slice-10.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = 18110;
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

async function waitDeg(cookie, deg, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const body = await (await fetch(`http://${host}:${httpPort}/pan`, { headers: { cookie } })).json();
    if (body?.pan && Math.abs(body.pan.deg - deg) < 0.6 && !body.pan.moving) return Date.now() - t0;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`угол ${deg} не достигнут`);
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
      FOX_UDP_TELEM_PORT: '18210',
      FOX_UDP_CMD_PORT: '18310',
      FOX_I2C_FAKE: '1',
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

  try {
    await waitHealth();
    const denied = await fetch(`http://${host}:${httpPort}/pan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deg: 10, speed: 100 }),
    });
    if (denied.status !== 401) throw new Error(`pan без сессии: ${denied.status}`);

    const cookie = await loginLocal(`http://${host}:${httpPort}`);
    const home = await (await fetch(`http://${host}:${httpPort}/pan`)).json();
    if (home?.pan?.deg !== 90) throw new Error(`home ${JSON.stringify(home)}`);
    if (home?.pan?.x !== 90 || home?.pan?.y !== 90) throw new Error(`home xy ${JSON.stringify(home)}`);
    if (!home.pan.fake) throw new Error('ожидали fake I2C на хосте');

    await fetch(`http://${host}:${httpPort}/pan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ deg: 0, speed: 200 }),
    });
    const fast = await waitDeg(cookie, 0, 1500);

    await fetch(`http://${host}:${httpPort}/pan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ deg: 180, speed: 700 }),
    });
    const slow = await waitDeg(cookie, 180, 2500);
    if (!(slow > fast)) throw new Error(`скорость не меняет время: fast=${fast} slow=${slow}`);

    const snap = await (await fetch(`http://${host}:${httpPort}/snapshot`)).json();
    if (snap?.pan?.deg !== 180) throw new Error(`snapshot pan ${JSON.stringify(snap?.pan)}`);

    await fetch(`http://${host}:${httpPort}/pan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ y: 30, speed: 200 }),
    });
    const tY = Date.now();
    while (Date.now() - tY < 1500) {
      const body = await (await fetch(`http://${host}:${httpPort}/pan`, { headers: { cookie } })).json();
      if (body?.pan && Math.abs(body.pan.y - 30) < 0.6 && !body.pan.moving) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    const afterY = await (await fetch(`http://${host}:${httpPort}/pan`, { headers: { cookie } })).json();
    if (Math.abs((afterY?.pan?.y ?? -1) - 30) >= 0.6) throw new Error(`ось Y ${JSON.stringify(afterY)}`);

    console.log(JSON.stringify({ ok: true, fast, slow, pan: snap.pan, log: log.trim() }, null, 2));
  } finally {
    kill(piChild);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
