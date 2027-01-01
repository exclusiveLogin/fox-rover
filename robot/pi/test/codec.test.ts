import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FxType } from '../src/domain/protocol/piS3.js';
import {
  decodeFrame,
  decodeHello,
  decodeTelem,
  encodeFrame,
  encodeHello,
  encodeTelem,
} from '../src/infrastructure/udp/codec.js';

test('codec: HELLO roundtrip и отброс чужого magic', () => {
  const payload = encodeHello({
    protoVer: 1,
    fwMajor: 0,
    fwMinor: 2,
    fwPatch: 0,
    driver: 1,
    bootId: 0xabcd,
  });
  const raw = encodeFrame(FxType.hello, 7, payload);
  const frame = decodeFrame(raw);
  assert.ok(frame);
  assert.equal(frame.seq, 7);
  assert.equal(frame.type, FxType.hello);
  const hello = decodeHello(frame.payload);
  assert.ok(hello);
  assert.equal(hello.bootId, 0xabcd);
  assert.equal(hello.driver, 1);

  const bad = Buffer.from(raw);
  bad[0] = 0x00;
  assert.equal(decodeFrame(bad), null);
});

test('codec: TELEM поля little-endian', () => {
  const payload = encodeTelem({
    leftApplied: -100,
    rightApplied: 250,
    stopMode: 1,
    flags: 0b101,
    rssi: -62,
    heapKb: 180,
    cmdAgeMs: 40,
    rxErr: 3,
  });
  const frame = decodeFrame(encodeFrame(FxType.telem, 1, payload));
  assert.ok(frame);
  const telem = decodeTelem(frame.payload);
  assert.ok(telem);
  assert.equal(telem.leftApplied, -100);
  assert.equal(telem.rightApplied, 250);
  assert.equal(telem.rssi, -62);
  assert.equal(telem.rxErr, 3);
});
