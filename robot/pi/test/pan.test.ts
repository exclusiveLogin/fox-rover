import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PanService } from '../src/application/pan/panService.js';
import { clampDeg, clampSpeed, degToTicks } from '../src/domain/servo/pan.js';
import { FakeI2cBus } from '../src/infrastructure/i2c/fakeI2cBus.js';
import { Pca9685 } from '../src/infrastructure/i2c/pca9685.js';
import { createLogger } from '../src/infrastructure/log/logger.js';

test('pan: clamp угла и скорости, тики 0/90/180', () => {
  assert.equal(clampDeg(-10), 0);
  assert.equal(clampDeg(200), 180);
  assert.equal(clampSpeed(1), 30);
  assert.equal(clampSpeed(9000), 3000);
  assert.ok(degToTicks(0) < degToTicks(90));
  assert.ok(degToTicks(90) < degToTicks(180));
});

test('pca: init пишет адрес 0x40, канал 0 PAN', async () => {
  const bus = new FakeI2cBus();
  const pca = new Pca9685(bus, 0x40);
  await pca.init();
  await pca.setChannel(0, degToTicks(90));
  assert.ok(bus.writes.some((w) => w.addr === 0x40 && w.reg === 0xfe));
  assert.ok(bus.writes.some((w) => w.addr === 0x40 && w.reg === 0x06));
});

test('pan: скорость задаёт время хода', async () => {
  const bus = new FakeI2cBus();
  const pca = new Pca9685(bus, 0x40);
  await pca.init();
  const pan = new PanService(pca, createLogger('[pan-test]'), true);
  await pan.home();
  pan.setPan(0, 80);
  await new Promise((r) => setTimeout(r, 40));
  const mid = pan.getState();
  assert.equal(mid.moving, true);
  assert.ok(mid.deg < 90);
  await new Promise((r) => setTimeout(r, 80));
  const done = pan.getState();
  assert.equal(done.moving, false);
  assert.equal(done.deg, 0);
  pan.stop();
});
