#!/usr/bin/env node
/**
 * DoD слайса 02: codec-тесты, сборка Pi, fake S3, лог HELLO+TELEM.
 * Прошивку собирает отдельно: bash tools/build-firmware.sh esp32s3
 * Запуск из корня: node tools/dod/slice-02.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const httpPort = Number.parseInt(process.env.FOX_PI_HTTP_PORT ?? '18102', 10);
const telemPort = Number.parseInt(process.env.FOX_UDP_TELEM_PORT ?? '18202', 10);
const host = '127.0.0.1';

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} → ${r.status}`);
  }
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
      if (res.ok && body?.ok === true && body?.state === 'idle') return body;
      last = JSON.stringify(body);
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`health не idle за ${ms} мс: ${last}`);
}

async function waitLog(getLog, re, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (re.test(getLog())) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`в логе нет ${re}:\n${getLog()}`);
}

function checkFirmwareTree() {
  const cmake = readFileSync(resolve(root, 'firmware/esp32s3/CMakeLists.txt'), 'utf8');
  if (!/PROJECT_VER "0\.2\.[0-9]+"/.test(cmake)) {
    throw new Error('ожидали PROJECT_VER 0.2.x');
  }
  const kcfg = readFileSync(resolve(root, 'firmware/esp32s3/main/Kconfig.projbuild'), 'utf8');
  if (!/fox-s3/.test(kcfg)) {
    throw new Error('в Kconfig нет hostname fox-s3');
  }
  const main = readFileSync(resolve(root, 'firmware/esp32s3/main/main.c'), 'utf8');
  if (/UDP_PORT 5000/.test(main) || /pong/.test(main)) {
    throw new Error('заглушка :5000 ещё в main.c');
  }
  const devices = JSON.parse(readFileSync(resolve(root, 'devices.json'), 'utf8'));
  const rover = devices.devices.find((d) => d.id === 'rover');
  if (rover?.hostname !== 'fox-s3') {
    throw new Error(`devices.json hostname=${rover?.hostname}`);
  }
  const verPath = resolve(root, 'firmware/dist/esp32s3/VERSION');
  if (existsSync(verPath)) {
    const ver = readFileSync(verPath, 'utf8').trim();
    if (!/^0\.2\./.test(ver)) {
      throw new Error(`dist VERSION=${ver}, сначала bash tools/build-firmware.sh esp32s3`);
    }
  }
}

async function main() {
  checkFirmwareTree();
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
      FOX_S3_CMD_HOST: '127.0.0.1',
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
    const health = await waitHealth(`http://${host}:${httpPort}/health`, 8000);
    fake = spawn(process.execPath, [resolve(root, 'tools/dod/fake-s3.mjs')], {
      cwd: root,
      env: {
        ...process.env,
        FOX_UDP_TELEM_PORT: String(telemPort),
        FOX_FAKE_S3_PI: host,
      },
      stdio: 'ignore',
    });
    await waitLog(() => log, /HELLO from /, 4000);
    await waitLog(() => log, /TELEM from /, 4000);
    console.log(JSON.stringify({ ok: true, health, telemPort, log: log.trim() }, null, 2));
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
