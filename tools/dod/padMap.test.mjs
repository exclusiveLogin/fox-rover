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

function axisFromPad(axes, pad) {
  if (!pad || pad.kind !== 'axis') return null;
  let v = axes[pad.index] ?? 0;
  if (pad.invert) v = -v;
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

function padToDriveMapped(axes, mode, map) {
  const mappedX = axisFromPad(axes, map.drive_x?.pad);
  const mappedY = axisFromPad(axes, map.drive_y?.pad);
  if (mappedX === null && mappedY === null) return padToDrive(axes, mode);
  const fallback = padToDrive(axes, mode);
  return {
    x: applyDeadzone(mappedX ?? fallback.x),
    y: applyDeadzone(mappedY ?? fallback.y),
  };
}

function axisFromKeys(held, keys) {
  if (!keys) return 0;
  const pos = keys.pos.some((k) => held.has(k));
  const neg = keys.neg.some((k) => held.has(k));
  if (pos === neg) return 0;
  return pos ? 1 : -1;
}

assert.equal(applyDeadzone(0.02), 0);
assert.equal(applyDeadzone(-0.5), -0.5);
assert.deepEqual(padToDrive([0, -1, 0.4, 0], 'dual'), { x: 0.4, y: 1 });
assert.deepEqual(padToDrive([0.3, 0.5, 0, 0], 'single'), { x: 0.3, y: -0.5 });
assert.deepEqual(padToDrive([], 'dual'), { x: 0, y: 0 });

const mapped = padToDriveMapped(
  [0, 0.5, -0.4, 0],
  'dual',
  {
    drive_x: { pad: { kind: 'axis', index: 2 } },
    drive_y: { pad: { kind: 'axis', index: 1, invert: true } },
  },
);
assert.deepEqual(mapped, { x: -0.4, y: -0.5 });
assert.equal(axisFromKeys(new Set(['KeyW']), { pos: ['KeyW'], neg: ['KeyS'] }), 1);
assert.equal(axisFromKeys(new Set(['KeyS']), { pos: ['KeyW'], neg: ['KeyS'] }), -1);
assert.equal(axisFromKeys(new Set(['KeyW', 'KeyS']), { pos: ['KeyW'], neg: ['KeyS'] }), 0);
assert.equal(axisFromKeys(new Set(), { pos: ['KeyW'], neg: ['KeyS'] }), 0);
console.log('padMap ok');
