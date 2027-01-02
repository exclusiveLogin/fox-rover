#!/usr/bin/env node
/**
 * DoD слайса 14: фейк лидаров, скан на /dash, тумблер TS01.
 * Запуск: node tools/dod/slice-14.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const site = resolve(root, 'site');
const shots = resolve(root, '.factory/goals/14/screens');
const httpPort = 18114;
const previewPort = 4184;
const host = '127.0.0.1';

function run(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
    env: env ?? process.env,
  });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} → ${r.status}`);
}

function kill(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  } else child.kill('SIGTERM');
}

async function waitUrl(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`нет ответа ${url}`);
}

async function main() {
  mkdirSync(shots, { recursive: true });
  run('npm', ['install', '--include=dev'], pi);
  run('npm', ['test'], pi);
  run('npm', ['run', 'build'], pi);
  run('npm', ['install'], site);
  run('npx', ['playwright', 'install', 'chromium'], site);
  run('npm', ['run', 'build'], site);

  const fakeDev = spawn(process.execPath, [resolve(root, 'tools/dod/fake-devices.mjs')], {
    cwd: root,
    env: { ...process.env, FOX_DEVICES_PORT: '18090' },
    stdio: 'ignore',
  });
  const piChild = spawn(process.execPath, ['dist/index.js'], {
    cwd: pi,
    env: {
      ...process.env,
      FOX_PI_HTTP_HOST: host,
      FOX_PI_HTTP_PORT: String(httpPort),
      FOX_UDP_TELEM_PORT: '18214',
      FOX_UDP_CMD_PORT: '18314',
      FOX_I2C_FAKE: '1',
      FOX_UI_TRUST_LOCAL: '1',
      FOX_LIDAR_FAKE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const preview = spawn(
    'npx',
    ['vite', 'preview', '--host', host, '--port', String(previewPort), '--strictPort'],
    {
      cwd: site,
      env: { ...process.env, FOX_PI_HTTP_PORT: String(httpPort), FOX_DEVICES_PORT: '18090' },
      stdio: 'ignore',
      shell: process.platform === 'win32',
    },
  );

  try {
    await waitUrl(`http://${host}:${httpPort}/health`, 8000);
    await waitUrl(`http://${host}:${previewPort}/login`, 12000);
    const cookie = await loginLocal(`http://${host}:${httpPort}`);
    const snap = await fetch(`http://${host}:${httpPort}/snapshot`, { headers: { cookie } }).then((r) => r.json());
    if (!snap.lidar?.scan360?.points?.length) throw new Error('фейк 360 без точек');

    const require = createRequire(resolve(site, 'package.json'));
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 980 } });
    await page.goto(`http://${host}:${previewPort}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL('**/pult');
    await page.goto(`http://${host}:${previewPort}/dash`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Дашборд' }).waitFor();
    await page.locator('[data-lidar-points]').waitFor();
    await page.waitForFunction(() => Number(document.querySelector('[data-lidar-points]')?.getAttribute('data-lidar-points') ?? 0) > 10);
    await page.getByLabel('линейный TS01').check();
    await page.getByText(/TS \d+ мм/).waitFor({ timeout: 8000 });
    await page.screenshot({ path: resolve(shots, 'dash-lidar-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: resolve(shots, 'dash-lidar-mobile.png'), fullPage: true });
    await browser.close();
    console.log(JSON.stringify({ ok: true, shots }, null, 2));
  } finally {
    kill(preview);
    kill(piChild);
    kill(fakeDev);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
