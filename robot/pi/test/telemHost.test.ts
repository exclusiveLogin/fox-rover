/**
 * TELEM/HELLO подставляют IP S3 в цель команд, если discovery по лизам молчит.
 */

import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { test } from 'node:test';
import { emptyS3Link } from '../src/application/telemetry/s3Link.js';
import { FxType } from '../src/domain/protocol/piS3.js';
import { createLogger } from '../src/infrastructure/log/logger.js';
import { encodeFrame, encodeHello, encodeTelem } from '../src/infrastructure/udp/codec.js';
import { createCmdSend } from '../src/infrastructure/udp/cmdSend.js';
import { createTelemListen } from '../src/infrastructure/udp/telemListen.js';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('telem: HELLO/TELEM отдают IP источника в onHost', async () => {
  const port = 18242;
  const link = emptyS3Link();
  const seen: string[] = [];
  const telem = createTelemListen({
    port,
    host: '127.0.0.1',
    link,
    log: createLogger('[telem-host]'),
    onHost: (ip) => seen.push(ip),
  });
  await telem.start();
  const sock = dgram.createSocket('udp4');
  try {
    const hello = encodeFrame(
      FxType.hello,
      1,
      encodeHello({
        protoVer: 1,
        fwMajor: 0,
        fwMinor: 2,
        fwPatch: 4,
        driver: 1,
        bootId: 1,
      }),
    );
    await new Promise<void>((resolve, reject) => {
      sock.send(hello, port, '127.0.0.1', (err) => (err ? reject(err) : resolve()));
    });
    await wait(50);
    assert.equal(link.s3Host, '127.0.0.1');
    assert.deepEqual(seen, ['127.0.0.1']);

    const cmd = createCmdSend({ port: 18241, log: createLogger('[telem-host]') });
    assert.equal(cmd.sendDrive(0, 0, 0), false);
    cmd.setTarget(seen[0] ?? null);
    assert.equal(cmd.sendDrive(0, 0, 0), true);
    cmd.close();

    const telemFrame = encodeFrame(
      FxType.telem,
      2,
      encodeTelem({
        leftApplied: 0,
        rightApplied: 0,
        stopMode: 0,
        flags: 0,
        rssi: -50,
        heapKb: 200,
        cmdAgeMs: 10,
        rxErr: 0,
      }),
    );
    await new Promise<void>((resolve, reject) => {
      sock.send(telemFrame, port, '127.0.0.1', (err) => (err ? reject(err) : resolve()));
    });
    await wait(50);
    assert.equal(seen.length, 2);
    assert.equal(link.s3Host, '127.0.0.1');
  } finally {
    sock.close();
    await telem.stop();
  }
});
