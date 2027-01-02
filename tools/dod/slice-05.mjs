#!/usr/bin/env node
/**
 * DoD слайса 05: curl XY → left/right, jog, demo рвётся estop.
 * Запуск: node tools/dod/slice-05.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = 18105;
const telemPort = 18205;
const cmdPort = 18305;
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
      if (body?.state === 'idle') return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('health timeout');
}

async function waitTelem(pred, ms) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = (await (await fetch(`http://${host}:${httpPort}/telem`)).json()).telem;
    if (pred(last)) return last;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`telem: ${JSON.stringify(last)}`);
}

let cookie = '';

async function post(path, body) {
  const res = await fetch(`http://${host}:${httpPort}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : '{}',
  });
  return { status: res.status, json: await res.json() };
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
  try {
    await waitHealth();
    cookie = await loginLocal(`http://${host}:${httpPort}`);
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
    await waitTelem((t) => t != null, 4000);
    await post('/link', { up: true });

    const xy = await post('/drive', { x: 0, y: 1 });
    if (!xy.json.ok || !xy.json.out || xy.json.out.left < 800) {
      throw new Error(`XY вперёд: ${JSON.stringify(xy.json)}`);
    }
    await waitTelem((t) => t && t.leftApplied > 800 && t.rightApplied > 800, 2000);

    const jog = await post('/jog', { side: 'left', dir: 1 });
    if (!jog.json.ok || jog.json.out.left !== 400 || jog.json.out.right !== 0) {
      throw new Error(`jog: ${JSON.stringify(jog.json)}`);
    }

    await post('/stop', {});
    await waitTelem((t) => t && t.leftApplied === 0 && t.rightApplied === 0, 2000);

    await post('/demo/start', {});
    await waitTelem((t) => t && (t.leftApplied !== 0 || t.rightApplied !== 0), 2000);
    await post('/estop', {});
    const health = await (await fetch(`http://${host}:${httpPort}/health`)).json();
    if (health.state !== 'estop') throw new Error(`после estop state=${health.state}`);
    const blocked = await post('/drive', { x: 0, y: 1 });
    if (blocked.json.ok) throw new Error('demo/drive обошли estop');

    if (!/applied L=/.test(log) || !/demo start/.test(log) || !/estop/.test(log)) {
      throw new Error(`лог неполный:\n${log}`);
    }

    console.log(JSON.stringify({ ok: true, xy: xy.json.out, jog: jog.json.out, log: log.trim() }, null, 2));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`${msg}\n--- log ---\n${log}`);
  } finally {
    kill(fake);
    kill(piChild);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
