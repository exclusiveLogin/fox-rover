#!/usr/bin/env node
/** Unit карты осей Gamepad. Запуск: node tools/dod/padMap.test.mjs */

import assert from 'node:assert/strict';

function applyDeadzone(v, dz = 0.08) {
  if (!Number.isFinite(v)) return 0;
  return Math.abs(v) < dz ? 0 : Math.max(-1, Math.min(1, v));
}

function padToDrive(axes, mode) {
  const steer = applyDeadzone(mode === 'single' ? (axes[0] ?? 0) : (axes[2] ?? axes[0] ?? 0));
  const throttle = applyDeadzone(-(axes[1] ?? 0));
  return { x: steer, y: throttle };
}

assert.equal(applyDeadzone(0.02), 0);
assert.equal(applyDeadzone(-0.5), -0.5);
assert.deepEqual(padToDrive([0, -1, 0.4, 0], 'dual'), { x: 0.4, y: 1 });
assert.deepEqual(padToDrive([0.3, 0.5, 0, 0], 'single'), { x: 0.3, y: -0.5 });
assert.deepEqual(padToDrive([], 'dual'), { x: 0, y: 0 });
console.log('padMap ok');
