/**
 * Слушатель телеметрии Pi :42002. Принимает HELLO и TELEM от S3.
 */

import dgram from 'node:dgram';
import { FxType } from '../../domain/protocol/piS3.js';
import type { S3LinkState } from '../../application/telemetry/s3Link.js';
import type { Logger } from '../log/logger.js';
import { decodeFrame, decodeHello, decodeTelem } from './codec.js';

export type TelemListen = {
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

export function createTelemListen(opts: {
  port: number;
  host?: string;
  link: S3LinkState;
  log: Logger;
  /** IP источника HELLO/TELEM: запасной адрес команд, если лизы AP недоступны. */
  onHost?: (ip: string) => void;
}): TelemListen {
  const sock = dgram.createSocket('udp4');
  let bound = false;

  sock.on('message', (msg, rinfo) => {
    const frame = decodeFrame(msg);
    if (!frame) {
      opts.link.rxErr += 1;
      return;
    }
    if (frame.type === FxType.hello) {
      const hello = decodeHello(frame.payload);
      if (!hello) {
        opts.link.rxErr += 1;
        return;
      }
      opts.link.hello = hello;
      opts.link.helloCount += 1;
      opts.link.s3Host = rinfo.address;
      opts.onHost?.(rinfo.address);
      opts.log.info(
        `HELLO from ${rinfo.address} fw=${hello.fwMajor}.${hello.fwMinor}.${hello.fwPatch} driver=${hello.driver} boot=${hello.bootId} seq=${frame.seq}`,
      );
      return;
    }
    if (frame.type === FxType.telem) {
      const telem = decodeTelem(frame.payload);
      if (!telem) {
        opts.link.rxErr += 1;
        return;
      }
      opts.link.telem = telem;
      opts.link.telemCount += 1;
      opts.link.lastTelemAt = Date.now();
      opts.link.s3Host = rinfo.address;
      opts.onHost?.(rinfo.address);
      if (opts.link.telemCount === 1 || opts.link.telemCount % 20 === 0) {
        opts.log.info(
          `TELEM from ${rinfo.address} n=${opts.link.telemCount} L=${telem.leftApplied} R=${telem.rightApplied} seq=${frame.seq}`,
        );
      }
    }
  });

  return {
    start: () =>
      new Promise((resolve, reject) => {
        sock.once('error', reject);
        sock.bind(opts.port, opts.host ?? '0.0.0.0', () => {
          sock.off('error', reject);
          bound = true;
          opts.log.info(`udp telem :${opts.port}`);
          resolve();
        });
      }),
    stop: () =>
      new Promise((resolve) => {
        if (!bound) {
          resolve();
          return;
        }
        sock.close(() => resolve());
      }),
  };
}
