import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSnapshot } from '../src/application/queries/getSnapshot.js';
import { emptyS3Link } from '../src/application/telemetry/s3Link.js';

test('snapshot: OSD-поля на месте, CAM пустой без выдумки', () => {
  const link = emptyS3Link();
  link.s3Host = '10.42.0.24';
  link.lastTelemAt = Date.now();
  link.telem = {
    leftApplied: 100,
    rightApplied: -50,
    stopMode: 0,
    flags: 0x05,
    rssi: -60,
    heapKb: 180,
    cmdAgeMs: 20,
    rxErr: 0,
  };
  const snap = getSnapshot({
    state: 'drive',
    link,
    drive: { left: 100, right: -50, stop_mode: 0 },
    startedAt: Date.now() - 5000,
    pan: {
      deg: 90,
      x: 90,
      y: 90,
      target: 90,
      target_x: 90,
      target_y: 90,
      speed: 400,
      moving: false,
      fake: true,
    },
  });
  assert.equal(snap.s3.online, true);
  assert.equal(snap.s3.rssi, -60);
  assert.equal(snap.s3.ip, '10.42.0.24');
  assert.equal(snap.drive.left, 100);
  assert.equal(snap.link_guard_trip, true);
  assert.equal(snap.cam.online, false);
  assert.equal(snap.cam.psram_mb, null);
  assert.equal(snap.s3.uptime_s, null);
  assert.equal(snap.pan.deg, 90);
  assert.equal(snap.pan.x, 90);
  assert.equal(snap.pan.y, 90);
  assert.equal(snap.pan.fake, true);
  assert.equal(snap.lidar.scan360.online, false);
  assert.equal(snap.lidar.linear.enabled, false);
});
