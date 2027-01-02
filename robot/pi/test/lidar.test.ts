import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LdsAssembler, parseLdsPacket } from '../src/infrastructure/lidar/ldsParser.js';
import { parseTs01Chunk } from '../src/infrastructure/lidar/ts01Parser.js';
import { LidarHub } from '../src/infrastructure/lidar/lidarHub.js';
import { loadEnv } from '../src/infrastructure/config/loadEnv.js';
import { createLogger } from '../src/infrastructure/log/logger.js';

function samplePacket(): Buffer {
  const pkt = Buffer.alloc(22);
  pkt[0] = 0xfa;
  pkt[1] = 0xa0;
  pkt.writeUInt16LE(19200, 2); // 300 RPM
  pkt[4] = 0xd0;
  pkt[5] = 0x07; // 2000 mm
  pkt[6] = 0x10;
  pkt[7] = 0x00;
  pkt[8] = 0x00;
  pkt[9] = 0x80; // invalid
  return pkt;
}

test('lds: пакет 0xFA, 4 точки, invalid и reverse', () => {
  const parsed = parseLdsPacket(samplePacket(), true);
  assert.ok(parsed);
  assert.equal(parsed.speed_rpm, 300);
  assert.equal(parsed.readings[0].angle, 0);
  assert.equal(parsed.readings[0].distance, 2000);
  assert.equal(parsed.readings[1].distance, null);
  assert.equal(parsed.readings[1].angle, 359);
  const fwd = parseLdsPacket(samplePacket(), false);
  assert.equal(fwd?.readings[1].angle, 1);
});

test('lds: сборщик склеивает поток и пропускает мусор', () => {
  const asm = new LdsAssembler();
  const junk = Buffer.from([0x00, 0xfa, 0x11]);
  const pkts = asm.push(Buffer.concat([junk, samplePacket()]));
  assert.equal(pkts.length, 1);
  assert.equal(pkts[0][1], 0xa0);
});

test('ts01: ASCII мм, иначе null', () => {
  assert.equal(parseTs01Chunk(Buffer.from('Range 1234 mm\n')), 1234);
  assert.equal(parseTs01Chunk(Buffer.from([0x01])), null);
});

test('lidar hub: нет порта — сервис жив, фейк даёт точки', () => {
  const log = createLogger('[test]');
  const offline = new LidarHub(
    loadEnv({
      envPath: '/no-such-env',
      env: { FOX_LIDAR_FAKE: '0', FOX_LIDAR_360: '/dev/fox-no-lidar', FOX_LIDAR_LINEAR: '' },
    }),
    log,
  );
  offline.start();
  const empty = offline.view();
  assert.equal(empty.scan360.online, false);
  assert.equal(empty.linear.enabled, false);
  offline.stop();

  const fake = new LidarHub(loadEnv({ envPath: '/no-such-env', env: { FOX_LIDAR_FAKE: '1' } }), log);
  fake.start();
  fake.setLinearEnabled(true);
  const view = fake.view();
  assert.equal(view.scan360.fake, true);
  assert.ok(view.scan360.points.length > 10);
  assert.equal(view.linear.enabled, true);
  fake.stop();
});
