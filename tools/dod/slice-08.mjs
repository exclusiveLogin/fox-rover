#!/usr/bin/env node
/**
 * DoD слайса 08: пульт F, fake CAM/devices, Playwright, скрины.
 * Запуск: node tools/dod/slice-08.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const site = resolve(root, 'site');
const shots = resolve(root, '.factory/goals/08/screens');
const httpPort = 18108;
const previewPort = 4173;
const host = '127.0.0.1';
const keep = process.env.FOX_DOD_KEEP === '1';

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

  const fakeCam = spawn(process.execPath, [resolve(root, 'tools/dod/fake-cam.mjs')], {
    cwd: root,
    stdio: 'ignore',
  });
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
      FOX_UDP_TELEM_PORT: '18208',
      FOX_UDP_CMD_PORT: '18308',
      FOX_I2C_FAKE: '1',
      FOX_CAM_HOST: host,
      FOX_CAM_HTTP_PORT: '18080',
      FOX_CAM_STREAM_PORT: '18081',
      FOX_UI_TRUST_LOCAL: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: keep,
  });
  const preview = spawn(
    'npx',
    ['vite', 'preview', '--host', host, '--port', String(previewPort), '--strictPort'],
    {
      cwd: site,
      env: { ...process.env, FOX_PI_HTTP_PORT: String(httpPort), FOX_DEVICES_PORT: '18090' },
      stdio: 'ignore',
      shell: process.platform === 'win32',
      detached: keep,
    },
  );

  let failed = false;
  try {
    await waitUrl(`http://${host}:${httpPort}/health`, 8000);
    await waitUrl(`http://${host}:${previewPort}/login`, 12000);

    const require = createRequire(resolve(site, 'package.json'));
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

    await page.goto(`http://${host}:${previewPort}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL('**/pult');
    await page.getByRole('button', { name: 'Старт стрим' }).waitFor();
    await page.getByText('есть обновление').waitFor({ state: 'hidden' }).catch(() => undefined);
    if (await page.getByRole('button', { name: 'есть обновление' }).count()) {
      throw new Error('чип OTA не должен быть без must_upd');
    }
    await page.screenshot({ path: resolve(shots, 'pult-desktop.png'), fullPage: true });

    await page.getByRole('button', { name: 'Старт стрим' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Фото' }).click();
    await page.getByRole('button', { name: 'LED' }).click();
    await page.getByRole('application', { name: 'подвес' }).waitFor();
    await page.getByLabel('подвес X 90°').waitFor();
    await page.getByLabel('подвес Y 90°').waitFor();
    await page.getByLabel('один стик').check();
    await page.getByRole('button', { name: 'STOP', exact: true }).click();
    await page.getByRole('button', { name: 'Estop' }).click();
    await page.screenshot({ path: resolve(shots, 'pult-after-actions.png'), fullPage: true });

    await fetch(`http://${host}:18090/debug/must`, { method: 'POST' });
    await page.waitForTimeout(4500);
    await page.getByRole('button', { name: 'есть обновление' }).click();
    await page.getByRole('button', { name: 'Обновить' }).waitFor();
    await page.screenshot({ path: resolve(shots, 'pult-ota-chip.png'), fullPage: true });

    await page.getByRole('button', { name: /тему/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.screenshot({ path: resolve(shots, 'pult-dark.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: resolve(shots, 'pult-mobile.png'), fullPage: true });

    await browser.close();
    console.log(JSON.stringify({ ok: true, preview: `http://${host}:${previewPort}/pult`, shots, keep }, null, 2));
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    if (!keep || failed) {
      kill(preview);
      kill(piChild);
      kill(fakeCam);
      kill(fakeDev);
    } else {
      preview.unref();
      piChild.unref();
      fakeCam.unref();
      fakeDev.unref();
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
