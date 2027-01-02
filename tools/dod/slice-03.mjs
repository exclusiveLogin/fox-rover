#!/usr/bin/env node
/**
 * DoD слайса 03: прошивка с drive, POST /drive, fake S3 отражает left/right.
 * Запуск из корня: node tools/dod/slice-03.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = Number.parseInt(process.env.FOX_PI_HTTP_PORT ?? '18103', 10);
const telemPort = Number.parseInt(process.env.FOX_UDP_TELEM_PORT ?? '18203', 10);
const cmdPort = Number.parseInt(process.env.FOX_UDP_CMD_PORT ?? '18303', 10);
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
  } else {
    child.kill('SIGTERM');
  }
}

async function waitHealth(url, ms) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < ms) {
    try {
      const res = await fetch(url);
      const body = await res.json();
      if (res.ok && body?.state === 'idle') return body;
      last = JSON.stringify(body);
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`health: ${last}`);
}

async function waitTelem(pred, ms) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    const res = await fetch(`http://${host}:${httpPort}/telem`);
    last = await res.json();
    if (pred(last?.telem)) return last.telem;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`telem не сошёлся: ${JSON.stringify(last)}`);
}

function checkTree() {
  const cmake = readFileSync(resolve(root, 'firmware/esp32s3/CMakeLists.txt'), 'utf8');
  if (!/PROJECT_VER "0\.2\.[1-9]"/.test(cmake)) throw new Error('ожидали 0.2.x ≥ 0.2.1');
  const drive = readFileSync(resolve(root, 'firmware/esp32s3/main/drive.c'), 'utf8');
  for (const pin of ['PIN_EN_L 1', 'PIN_EN_R 2', 'PIN_PWM_FL 4', 'PIN_PWM_RL 7']) {
    if (!drive.includes(pin)) throw new Error(`нет ${pin}`);
  }
  const ver = readFileSync(resolve(root, 'firmware/dist/esp32s3/VERSION'), 'utf8').trim();
  if (!/^0\.2\.[1-9]/.test(ver)) throw new Error(`dist VERSION=${ver}`);
}

let cookie = '';

async function postDrive(body) {
  const res = await fetch(`http://${host}:${httpPort}/drive`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(`POST /drive ${JSON.stringify(json)}`);
}

async function main() {
  checkTree();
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
    await waitHealth(`http://${host}:${httpPort}/health`, 8000);
    cookie = await loginLocal(`http://${host}:${httpPort}`);
    fake = spawn(process.execPath, [resolve(root, 'tools/dod/fake-s3.mjs')], {
      cwd: root,
      env: {
        ...process.env,
        FOX_UDP_TELEM_PORT: String(telemPort),
        FOX_UDP_CMD_PORT: String(cmdPort),
        FOX_FAKE_S3_PI: host,
      },
      stdio: 'ignore',
    });
    await waitTelem((t) => t && t.leftApplied === 0, 4000);
    await postDrive({ left: 400, right: -250, stop_mode: 0 });
    const moving = await waitTelem((t) => t && t.leftApplied === 400 && t.rightApplied === -250, 3000);
    await postDrive({ left: 0, right: 0, stop_mode: 1 });
    const brake = await waitTelem((t) => t && t.leftApplied === 0 && t.rightApplied === 0 && t.stopMode === 1, 3000);
    console.log(JSON.stringify({ ok: true, moving, brake, log: log.trim() }, null, 2));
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
