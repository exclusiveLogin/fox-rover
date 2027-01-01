#!/usr/bin/env node
/**
 * DoD слайса 01: сборка Pi, тесты, старт, GET /health, лог boot→idle, .env не в git.
 * Запуск из корня репо: node tools/dod/slice-01.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const port = Number.parseInt(process.env.FOX_PI_HTTP_PORT ?? '18100', 10);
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

function gitEnvTracked() {
  const r = spawnSync('git', ['ls-files', '--', 'robot/pi/.env', '.env'], {
    cwd: root,
    encoding: 'utf8',
  });
  return (r.stdout ?? '').trim();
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

async function main() {
  if (!existsSync(resolve(pi, 'package.json'))) {
    throw new Error('нет robot/pi/package.json');
  }

  run('npm', ['install', '--include=dev'], pi);
  run('npm', ['test'], pi);
  run('npm', ['run', 'build'], pi);

  const tracked = gitEnvTracked();
  if (tracked) {
    throw new Error(`.env попал в git: ${tracked}`);
  }

  const child = spawn(process.execPath, ['dist/index.js'], {
    cwd: pi,
    env: { ...process.env, FOX_PI_HTTP_HOST: host, FOX_PI_HTTP_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let log = '';
  child.stdout.on('data', (b) => {
    log += b.toString();
  });
  child.stderr.on('data', (b) => {
    log += b.toString();
  });

  try {
    const health = await waitHealth(`http://${host}:${port}/health`, 8000);
    if (!/boot→idle/.test(log) || !/pi service boot/.test(log)) {
      throw new Error(`в логе нет boot→idle:\n${log}`);
    }
    console.log(JSON.stringify({ ok: true, health, log: log.trim() }, null, 2));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`${msg}\n--- log ---\n${log}`);
  } finally {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
