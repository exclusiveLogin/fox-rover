#!/usr/bin/env node
/**
 * DoD слайса 11: fake CAM, прокси /cam/photo|led|stream, 401 без cookie.
 * Запуск: node tools/dod/slice-11.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = 18111;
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

async function main() {
  run('npm', ['install', '--include=dev'], pi);
  run('npm', ['test'], pi);
  run('npm', ['run', 'build'], pi);

  const fake = spawn(process.execPath, [resolve(root, 'tools/dod/fake-cam.mjs')], {
    cwd: root,
    stdio: 'ignore',
  });
  const piChild = spawn(process.execPath, ['dist/index.js'], {
    cwd: pi,
    env: {
      ...process.env,
      FOX_PI_HTTP_HOST: host,
      FOX_PI_HTTP_PORT: String(httpPort),
      FOX_UDP_TELEM_PORT: '18211',
      FOX_UDP_CMD_PORT: '18311',
      FOX_I2C_FAKE: '1',
      FOX_CAM_HOST: host,
      FOX_CAM_HTTP_PORT: '18080',
      FOX_CAM_STREAM_PORT: '18081',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitHealth();
    await new Promise((r) => setTimeout(r, 400));

    const denied = await fetch(`http://${host}:${httpPort}/cam/photo`);
    if (denied.status !== 401) throw new Error(`photo без сессии: ${denied.status}`);

    const cookie = await loginLocal(`http://${host}:${httpPort}`);
    const photo = await fetch(`http://${host}:${httpPort}/cam/photo`, { headers: { cookie } });
    if (photo.status !== 200) throw new Error(`photo ${photo.status}`);
    const jpeg = Buffer.from(await photo.arrayBuffer());
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('photo не JPEG');

    const ledOn = await fetch(`http://${host}:${httpPort}/cam/led`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ on: true }),
    });
    const ledBody = await ledOn.json();
    if (!ledBody.on) throw new Error(`led ${JSON.stringify(ledBody)}`);

    const ac1 = new AbortController();
    const ac2 = new AbortController();
    const stream = await fetch(`http://${host}:${httpPort}/cam/stream`, {
      headers: { cookie },
      signal: ac1.signal,
    });
    if (stream.status !== 200) throw new Error(`stream ${stream.status}`);
    const reader = stream.body.getReader();
    const chunk = await reader.read();
    const text = Buffer.from(chunk.value ?? []).toString('latin1');
    if (!text.includes('image/jpeg') && !(chunk.value?.[0] === 0xff)) {
      throw new Error('stream без JPEG');
    }

    const stream2 = await fetch(`http://${host}:${httpPort}/cam/stream`, {
      headers: { cookie },
      signal: ac2.signal,
    });
    if (stream2.status !== 200) throw new Error(`stream2 ${stream2.status}`);
    const reader2 = stream2.body.getReader();
    await reader2.read();

    const during = await (await fetch(`http://${host}:${httpPort}/snapshot`)).json();
    if (during?.cam?.stream_clients !== 2) {
      throw new Error(`stream_clients во время двух зрителей: ${during?.cam?.stream_clients}`);
    }
    const camDuring = await (await fetch('http://127.0.0.1:18080/debug/streams')).json();
    if (camDuring?.n !== 1) throw new Error(`CAM :81 клиентов ${camDuring?.n}, ждали 1`);

    ac1.abort();
    ac2.abort();
    await reader.cancel().catch(() => undefined);
    await reader2.cancel().catch(() => undefined);

    let stopped = null;
    for (let i = 0; i < 30; i++) {
      stopped = await (await fetch(`http://${host}:${httpPort}/snapshot`)).json();
      const camStopped = await (await fetch('http://127.0.0.1:18080/debug/streams')).json();
      if (stopped?.cam?.stream_clients === 0 && camStopped?.n === 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const camStopped = await (await fetch('http://127.0.0.1:18080/debug/streams')).json();
    if (stopped?.cam?.stream_clients !== 0) {
      throw new Error(`стоп не снял stream_clients: ${stopped?.cam?.stream_clients}`);
    }
    if (camStopped?.n !== 0) throw new Error(`стоп не погасил CAM :81: ${camStopped?.n}`);

    let snap = null;
    for (let i = 0; i < 20; i++) {
      snap = await (await fetch(`http://${host}:${httpPort}/snapshot`)).json();
      if (snap?.cam?.online) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!snap?.cam?.online) throw new Error(`cam offline ${JSON.stringify(snap?.cam)}`);

    console.log(JSON.stringify({ ok: true, photo: jpeg.length, led: ledBody, cam: snap.cam }, null, 2));
  } finally {
    kill(piChild);
    kill(fake);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
