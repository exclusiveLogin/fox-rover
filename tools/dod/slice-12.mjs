#!/usr/bin/env node
/**
 * DoD слайса 12: CV ready, плитки, слои, скрины.
 * Запуск: node tools/dod/slice-12.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const site = resolve(root, 'site');
const shots = resolve(root, '.factory/goals/12/screens');
const httpPort = 18112;
const previewPort = 4178;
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
      FOX_UDP_TELEM_PORT: '18212',
      FOX_UDP_CMD_PORT: '18312',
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
    await waitUrl(`http://${host}:${previewPort}/opencv.js`, 20000);

    const require = createRequire(resolve(site, 'package.json'));
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 980 } });

    await page.goto(`http://${host}:${previewPort}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL('**/pult');
    await page.getByRole('button', { name: 'Старт стрим' }).click();
    try {
      await page.locator('[data-cv-ready="1"]').waitFor({ timeout: 60000 });
    } catch (err) {
      const status = await page.locator('.cv__status').textContent().catch(() => '');
      const ready = await page.locator('.cv').getAttribute('data-cv-ready').catch(() => '');
      throw new Error(`CV не ready: status=${status} ready=${ready}; ${err instanceof Error ? err.message : err}`);
    }
    await page.locator('.cv-tile[aria-label="Scene"]').click();
    await page.locator('.cv-tile[aria-label="Motion"]').click();
    await page.locator('.cv-tile[aria-label="POI"]').click();
    await page.getByLabel('Edges').waitFor();
    await page.getByLabel('Gray').waitFor();
    if (await page.getByLabel('Gray').evaluate((el) => el.tagName !== 'INPUT')) {
      throw new Error('Gray должен быть ползунком');
    }
    await page.getByLabel('вебка').waitFor();
    await page.screenshot({ path: resolve(shots, 'cv-pult-desktop.png'), fullPage: true });

    await page.getByRole('button', { name: 'Base' }).click();
    await page.screenshot({ path: resolve(shots, 'cv-base-off.png'), fullPage: true });
    await page.getByRole('button', { name: 'Base' }).click();

    await page.goto(`http://${host}:${previewPort}/settings`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Hough порог').waitFor();
    await page.getByText('цвет горизонта').waitFor();
    await page.screenshot({ path: resolve(shots, 'cv-settings.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`http://${host}:${previewPort}/pult`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-cv-ready="1"]').waitFor({ timeout: 60000 });
    await page.screenshot({ path: resolve(shots, 'cv-pult-mobile.png'), fullPage: true });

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
