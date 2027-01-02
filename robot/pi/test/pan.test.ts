import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountVision } from '../src/application/vision/mountVision.js';
import { clampDeg, clampSpeed, degToTicks } from '../src/domain/servo/axis.js';
import { DEFAULT_VISION } from '../src/infrastructure/config/loadVision.js';
import { FakeI2cBus } from '../src/infrastructure/i2c/fakeI2cBus.js';
import { Pca9685 } from '../src/infrastructure/i2c/pca9685.js';
import { createLogger } from '../src/infrastructure/log/logger.js';
import type { CamProxy } from '../src/infrastructure/cam/camProxy.js';

function fakeCam(): CamProxy {
  return {
    status: () => ({ online: false, ip: null, led: null, stream_clients: 0 }),
    probe: async () => undefined,
    notifyClient: async () => undefined,
    target: () => null,
    pipe: () => undefined,
  };
}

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

test('vision: goXY двигает обе оси подвеса', async () => {
  const bus = new FakeI2cBus();
  const pca = new Pca9685(bus, 0x40);
  await pca.init();
  const vis = mountVision({
    pca,
    cam: fakeCam(),
    cfg: DEFAULT_VISION,
    log: createLogger('[pan-test]'),
    fake: true,
  });
  await vis.pan.home();
  vis.goXY(0, 180, 80);
  await new Promise((r) => setTimeout(r, 40));
  const mid = vis.panState();
  assert.equal(mid.moving, true);
  assert.ok(mid.x < 90);
  assert.ok(mid.y > 90);
  await new Promise((r) => setTimeout(r, 80));
  const done = vis.panState();
  assert.equal(done.moving, false);
  assert.equal(done.x, 0);
  assert.equal(done.y, 180);
  assert.equal(done.deg, 0);
  vis.pan.stop();
});

test('vision: cam держит свой stream path', () => {
  const vis = mountVision({
    pca: new Pca9685(new FakeI2cBus(), 0x40),
    cam: fakeCam(),
    cfg: DEFAULT_VISION,
    log: createLogger('[pan-test]'),
    fake: true,
  });
  assert.equal(vis.cam.id, 'espcam');
  assert.equal(vis.cam.stream.path, '/cam/stream');
  assert.equal(typeof vis.cam.stream.pipe, 'function');
  assert.equal(typeof vis.goX, 'function');
  assert.equal(typeof vis.goY, 'function');
  assert.equal(typeof vis.goXY, 'function');
});
