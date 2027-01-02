import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionStore } from '../src/application/auth/sessionStore.js';

test('control: старший ранг владеет, равный — кто первый, перехват кнопкой', () => {
  const s = createSessionStore();
  const a = s.create('user');
  const b = s.create('user');
  assert.equal(s.control()?.id, a, 'первый user получает управление');

  assert.equal(s.take(b), true, 'равный ранг может перехватить');
  assert.equal(s.control()?.id, b);

  const admin = s.create('admin');
  assert.equal(s.control()?.id, admin, 'admin забирает управление сразу');
  assert.equal(s.take(b), false, 'user не может отобрать у admin');

  s.drop(admin);
  assert.equal(s.control()?.id, b, 'после ухода admin управление вернулось');
  assert.equal(s.count(), 2);
});

test('control: без сессий владельца нет', () => {
  const s = createSessionStore();
  assert.equal(s.control(), null);
  assert.equal(s.take('nope'), false);
});
