import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyDeadzone, applyExpo, mixXY } from '../src/domain/drive/mixer.js';

test('mixer: центр в нуле, вперёд обе стороны плюс', () => {
  assert.equal(applyDeadzone(0.02, 0.08), 0);
  const stop = mixXY(0, 0);
  assert.deepEqual(stop, { left: 0, right: 0 });
  const fwd = mixXY(0, 1);
  assert.ok(fwd.left > 800 && fwd.right > 800);
  const turn = mixXY(1, 0);
  assert.ok(turn.left > 0 && turn.right < 0);
});

test('mixer: expo сжимает середину, лимит режет выход', () => {
  assert.ok(Math.abs(applyExpo(0.5, 1)) < 0.5);
  const limited = mixXY(0, 1, { deadzone: 0, expo: 0, expo_x: 0, expo_y: 0, limit: 0.5 });
  assert.equal(limited.left, 500);
  assert.equal(limited.right, 500);
});

test('mixer: отрицательный expo поднимает центр, оси раздельно', () => {
  assert.ok(Math.abs(applyExpo(0.5, -1)) > 0.5);
  const split = mixXY(0.5, 0.5, {
    deadzone: 0,
    expo: 0,
    expo_x: 1,
    expo_y: 0,
    limit: 1,
  });
  const linear = mixXY(0.5, 0.5, {
    deadzone: 0,
    expo: 0,
    expo_x: 0,
    expo_y: 0,
    limit: 1,
  });
  assert.ok(Math.abs(split.left) !== Math.abs(linear.left) || Math.abs(split.right) !== Math.abs(linear.right));
});
