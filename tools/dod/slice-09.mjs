#!/usr/bin/env node
/**
 * DoD слайса 09: settings save/reload, dash, виджеты OTA, скрины.
 * Запуск: node tools/dod/slice-09.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loginLocal } from './login-local.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const site = resolve(root, 'site');
const shots = resolve(root, '.factory/goals/09/screens');
const httpPort = 18109;
const previewPort = 4173;
const host = '127.0.0.1';
const settingsFile = resolve(tmpdir(), `fox-settings-${Date.now()}.json`);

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
      FOX_UDP_TELEM_PORT: '18209',
      FOX_UDP_CMD_PORT: '18309',
      FOX_I2C_FAKE: '1',
      FOX_UI_TRUST_LOCAL: '1',
      FOX_SETTINGS_PATH: settingsFile,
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

    const denied = await fetch(`http://${host}:${httpPort}/api/settings`);
    if (denied.status !== 401) throw new Error(`settings без сессии: ${denied.status}`);

    const cookie = await loginLocal(`http://${host}:${httpPort}`);
    const saved = await fetch(`http://${host}:${httpPort}/api/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ expo: 0.5, pan_speed: 700, limit: 0.8 }),
    });
    const savedBody = await saved.json();
    if (savedBody.settings?.expo !== 0.5) throw new Error(`save ${JSON.stringify(savedBody)}`);

    const again = await (
      await fetch(`http://${host}:${httpPort}/api/settings`, { headers: { cookie } })
    ).json();
    if (again.settings?.pan_speed !== 700) throw new Error(`reload ${JSON.stringify(again)}`);

    const require = createRequire(resolve(site, 'package.json'));
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`http://${host}:${previewPort}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL('**/pult');

    await page.goto(`http://${host}:${previewPort}/settings`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Настройки' }).waitFor();
    await page.getByRole('application', { name: 'проба XY' }).waitFor();
    await page.locator('label', { hasText: 'газ' }).locator('input').fill('20');
    await page.getByRole('button', { name: 'Сохранить' }).waitFor();
    await page.screenshot({ path: resolve(shots, 'settings-dirty-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await page.getByRole('button', { name: 'Сохранить' }).waitFor({ state: 'hidden' });
    await page.reload({ waitUntil: 'networkidle' });
    const expoVal = await page.locator('label', { hasText: 'газ' }).locator('input').inputValue();
    if (expoVal !== '20') throw new Error(`expo газ после reload: ${expoVal}`);
    await page.screenshot({ path: resolve(shots, 'settings-saved-desktop.png'), fullPage: true });

    await page.goto(`http://${host}:${previewPort}/devices`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Устройства' }).waitFor();
    await page.locator('.esp__name', { hasText: 'Raspberry Pi 3B+' }).waitFor();
    await page.locator('.esp__name', { hasText: 'ESP32-S3' }).waitFor();
    await page.locator('.esp__name', { hasText: 'ESP32-CAM' }).waitFor();
    await page.screenshot({ path: resolve(shots, 'devices-desktop.png'), fullPage: true });

    await page.goto(`http://${host}:${previewPort}/dash`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Дашборд' }).waitFor();
    await page.locator('.dash__log li').first().waitFor();
    const logBefore = await page.locator('.dash__log li').count();
    await page.waitForTimeout(1500);
    const logAfter = await page.locator('.dash__log li').count();
    if (logAfter > 80) throw new Error(`лог дашборда разросся: ${logAfter}`);
    if (logAfter > logBefore + 2) throw new Error(`лог дашборда шумит в idle: ${logBefore} → ${logAfter}`);
    await page.screenshot({ path: resolve(shots, 'dash-desktop.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`http://${host}:${previewPort}/settings`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(shots, 'settings-mobile.png'), fullPage: true });
    await page.goto(`http://${host}:${previewPort}/devices`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(shots, 'devices-mobile.png'), fullPage: true });
    await browser.close();

    console.log(JSON.stringify({ ok: true, settings: again.settings, shots }, null, 2));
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
