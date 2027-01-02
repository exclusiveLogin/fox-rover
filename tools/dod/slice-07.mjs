#!/usr/bin/env node
/**
 * DoD слайса 07: session/login, preview, Playwright login+ABOUT.
 * Запуск: node tools/dod/slice-07.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pi = resolve(root, 'robot/pi');
const site = resolve(root, 'site');
const shots = resolve(root, '.factory/goals/07/screens');
const httpPort = 18107;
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
  } else {
    child.kill('SIGTERM');
  }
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

  const piChild = spawn(process.execPath, ['dist/index.js'], {
    cwd: pi,
    env: {
      ...process.env,
      FOX_PI_HTTP_HOST: host,
      FOX_PI_HTTP_PORT: String(httpPort),
      FOX_UDP_TELEM_PORT: '18207',
      FOX_UDP_CMD_PORT: '18307',
      FOX_UI_TRUST_LOCAL: '1',
      FOX_UI_USER: 'fox',
      FOX_UI_PASSWORD: 'secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: keep,
  });

  const preview = spawn(
    'npx',
    ['vite', 'preview', '--host', host, '--port', String(previewPort), '--strictPort'],
    {
      cwd: site,
      env: { ...process.env, FOX_PI_HTTP_PORT: String(httpPort) },
      stdio: 'ignore',
      shell: process.platform === 'win32',
      detached: keep,
    },
  );

  let failed = false;
  try {
    await waitUrl(`http://${host}:${httpPort}/health`, 8000);
    await waitUrl(`http://${host}:${previewPort}/login`, 10000);

    const denied = await fetch(`http://${host}:${httpPort}/drive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ left: 0, right: 0 }),
    });
    if (denied.status !== 401) throw new Error(`drive без сессии: ${denied.status}`);

    const session = await (await fetch(`http://${host}:${httpPort}/api/session`)).json();
    if (!session.trusted) throw new Error('localhost должен быть trusted');

    const ap = await (
      await fetch(`http://${host}:${httpPort}/api/session`, {
        headers: { 'x-forwarded-for': '10.42.0.20' },
      })
    ).json();
    if (ap.trusted) throw new Error('AP 10.42.0.20 не должен быть trusted');

    const ts = await (
      await fetch(`http://${host}:${httpPort}/api/session`, {
        headers: { 'x-forwarded-for': '100.96.82.65' },
      })
    ).json();
    if (!ts.trusted) throw new Error('Tailscale должен быть trusted');

    const require = createRequire(resolve(site, 'package.json'));
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

    await page.goto(`http://${host}:${previewPort}/login`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Войти' }).waitFor();
    await page.screenshot({ path: resolve(shots, 'login-trusted-desktop.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: resolve(shots, 'login-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.getByRole('button', { name: /тему/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(11, 13, 16)');
    await page.screenshot({ path: resolve(shots, 'login-trusted-dark.png'), fullPage: true });
    await page.getByRole('button', { name: /тему/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(245, 243, 238)');

    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL('**/pult');
    await page.screenshot({ path: resolve(shots, 'pult-stub-desktop.png'), fullPage: true });

    await page.goto(`http://${host}:${previewPort}/about`, { waitUntil: 'networkidle' });
    await page.getByText('Создатель').waitFor();
    await page.getByText('Что внутри').waitFor();
    await page.screenshot({ path: resolve(shots, 'about-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: /тему/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.screenshot({ path: resolve(shots, 'about-dark.png'), fullPage: true });
    await page.getByRole('button', { name: /тему/ }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`http://${host}:${previewPort}/about`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: resolve(shots, 'about-mobile.png'), fullPage: true });

    await browser.close();

    // Форма: отдельный Pi без trust local — loopback видит поля логина.
    kill(preview);
    kill(piChild);

    const formPort = 18117;
    const formPreview = 4174;
    const formPi = spawn(process.execPath, ['dist/index.js'], {
      cwd: pi,
      env: {
        ...process.env,
        FOX_PI_HTTP_HOST: host,
        FOX_PI_HTTP_PORT: String(formPort),
        FOX_UDP_TELEM_PORT: '18217',
        FOX_UDP_CMD_PORT: '18317',
        FOX_UI_TRUST_LOCAL: '0',
        FOX_UI_TRUST_CIDR: '100.64.0.0/10',
        FOX_UI_USER: 'fox',
        FOX_UI_PASSWORD: 'secret',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const formPreviewChild = spawn(
      'npx',
      ['vite', 'preview', '--host', host, '--port', String(formPreview), '--strictPort'],
      {
        cwd: site,
        env: { ...process.env, FOX_PI_HTTP_PORT: String(formPort) },
        stdio: 'ignore',
        shell: process.platform === 'win32',
      },
    );

    try {
      await waitUrl(`http://${host}:${formPort}/health`, 8000);
      await waitUrl(`http://${host}:${formPreview}/login`, 10000);
      const formSession = await (await fetch(`http://${host}:${formPort}/api/session`)).json();
      if (formSession.trusted) throw new Error('без trust local loopback должен видеть форму');

      const browser2 = await chromium.launch();
      const formPage = await browser2.newPage({ viewport: { width: 1280, height: 800 } });
      await formPage.goto(`http://${host}:${formPreview}/login`, { waitUntil: 'networkidle' });
      await formPage.getByLabel('Логин').waitFor();
      await formPage.screenshot({ path: resolve(shots, 'login-form-desktop.png'), fullPage: true });
      await formPage.getByLabel('Логин').fill('fox');
      await formPage.getByLabel('Пароль').fill('nope');
      await formPage.getByRole('button', { name: 'Войти' }).click();
      await formPage.getByText('Не удалось войти').waitFor();
      await formPage.screenshot({ path: resolve(shots, 'login-form-error.png'), fullPage: true });
      await formPage.getByLabel('Пароль').fill('secret');
      await formPage.getByRole('button', { name: 'Войти' }).click();
      await formPage.waitForURL('**/pult');
      await browser2.close();
    } finally {
      kill(formPreviewChild);
      kill(formPi);
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          preview: `http://${host}:${previewPort}/login`,
          about: `http://${host}:${previewPort}/about`,
          shots,
          keep,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    if (!keep || failed) {
      kill(preview);
      kill(piChild);
    } else {
      preview.unref();
      piChild.unref();
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
