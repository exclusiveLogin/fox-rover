/**
 * HTTP-контур сессии: trusted loopback, форма AP, 401 без cookie.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionStore } from '../src/application/auth/sessionStore.js';
import { loadEnv } from '../src/infrastructure/config/loadEnv.js';
import { createLogger } from '../src/infrastructure/log/logger.js';
import { createHttpServer } from '../src/presentation/http/createHttpServer.js';

async function withServer(
  env: Record<string, string>,
  fn: (base: string) => Promise<void>,
): Promise<void> {
  const sessions = createSessionStore();
  const server = createHttpServer({
    getHealth: () => ({ ok: true, service: 'fox-rover-pi', state: 'idle' }),
    applyDrive: () => ({ ok: true }),
    config: loadEnv({ env }),
    sessions,
    log: createLogger('[auth-http]'),
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

function cookieFrom(res: Response): string {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return raw.map((c) => c.split(';')[0]).join('; ');
}

test('loopback trusted: login без пароля, drive с cookie', async () => {
  await withServer({}, async (base) => {
    const session = await (await fetch(`${base}/api/session`)).json();
    assert.equal(session.trusted, true);
    assert.equal(session.authenticated, false);

    const denied = await fetch(`${base}/drive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ left: 0, right: 0 }),
    });
    assert.equal(denied.status, 401);

    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(login.status, 200);
    const cookie = cookieFrom(login);
    assert.match(cookie, /fox_sid=/);

    const drive = await fetch(`${base}/drive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ left: 0, right: 0 }),
    });
    assert.equal(drive.status, 200);
  });
});

test('X-Forwarded-For AP: форма, неверный пароль без утечки', async () => {
  await withServer({ FOX_UI_USER: 'fox', FOX_UI_PASSWORD: 'secret' }, async (base) => {
    const headers = { 'x-forwarded-for': '10.42.0.20' };
    const session = await (await fetch(`${base}/api/session`, { headers })).json();
    assert.equal(session.trusted, false);

    const noPass = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(noPass.status, 401);
    assert.deepEqual(await noPass.json(), { ok: false, error: 'denied' });

    const bad = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ user: 'fox', password: 'nope' }),
    });
    assert.equal(bad.status, 401);
    assert.deepEqual(await bad.json(), { ok: false, error: 'denied' });

    const ok = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ user: 'fox', password: 'secret' }),
    });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).trusted, false);
  });
});

test('X-Forwarded-For Tailscale: trusted без пароля', async () => {
  await withServer({}, async (base) => {
    const session = await (
      await fetch(`${base}/api/session`, { headers: { 'x-forwarded-for': '100.96.82.65' } })
    ).json();
    assert.equal(session.trusted, true);
  });
});
