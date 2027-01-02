#!/usr/bin/env node
/**
 * DoD слайса 04: keepalive, обрыв линка, 500 мс → 0, 2000 мс → ручник если выбег.
 * Запуск: node tools/dod/slice-04.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = 18104;
const telemPort = 18204;
const cmdPort = 18304;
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
      const res = await fetch(`http://${host}:${httpPort}/health`);
      const body = await res.json();
      if (body?.state === 'idle') return body;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('health timeout');
}

async function telem() {
  const res = await fetch(`http://${host}:${httpPort}/telem`);
  return (await res.json()).telem;
}

async function waitTelem(pred, ms) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = await telem();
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
  return res.json();
}

async function main() {
  const ver = readFileSync(resolve(root, 'firmware/dist/esp32s3/VERSION'), 'utf8').trim();
  if (!/^0\.2\.[2-9]/.test(ver)) throw new Error(`VERSION=${ver}`);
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
    await post('/drive', { left: 300, right: 300, stop_mode: 0 });
    await waitTelem((t) => t && t.leftApplied === 300, 2000);

    const tDrop = Date.now();
    await post('/link', { up: false });
    const healthLost = await (await fetch(`http://${host}:${httpPort}/health`)).json();
    if (healthLost.state !== 'link_lost') throw new Error(`state=${healthLost.state}`);

    const zero = await waitTelem((t) => t && t.leftApplied === 0 && t.rightApplied === 0, 900);
    const dtZero = Date.now() - tDrop;
    if (dtZero > 800) throw new Error(`нули слишком поздно: ${dtZero} мс`);

    const braked = await waitTelem((t) => t && t.stopMode === 1, 2500);
    const dtBrake = Date.now() - tDrop;
    if (dtBrake > 2300) throw new Error(`ручник слишком поздно: ${dtBrake} мс`);

    console.log(JSON.stringify({ ok: true, dtZero, dtBrake, zero, braked, log: log.trim() }, null, 2));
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
