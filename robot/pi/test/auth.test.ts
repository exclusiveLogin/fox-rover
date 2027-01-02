import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionStore, readCookie } from '../src/application/auth/sessionStore.js';
import { ipInCidr, isTrustedIp, normalizeIp } from '../src/infrastructure/auth/clientIp.js';

test('normalizeIp: mapped IPv4 и loopback', () => {
  assert.equal(normalizeIp('::ffff:10.42.0.9'), '10.42.0.9');
  assert.equal(normalizeIp('::1'), '127.0.0.1');
});

test('trust: Tailscale CIDR, local, AP не trusted', () => {
  assert.equal(ipInCidr('100.96.82.65', '100.64.0.0/10'), true);
  assert.equal(ipInCidr('10.42.0.20', '100.64.0.0/10'), false);
  assert.equal(
    isTrustedIp('127.0.0.1', { trustCidr: '100.64.0.0/10', trustLocal: true }),
    true,
  );
  assert.equal(
    isTrustedIp('10.42.0.20', { trustCidr: '100.64.0.0/10', trustLocal: true }),
    false,
  );
});

test('session store и cookie', () => {
  const store = createSessionStore();
  const id = store.create();
  assert.equal(store.has(id), true);
  store.drop(id);
  assert.equal(store.has(id), false);
  assert.equal(readCookie('a=1; fox_sid=abc; b=2', 'fox_sid'), 'abc');
});
