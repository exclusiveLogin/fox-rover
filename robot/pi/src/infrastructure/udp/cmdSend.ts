/**
 * Отправка команд Pi → S3 на UDP :42001.
 * DRIVE, KEEPALIVE, ESTOP.
 */

import dgram from 'node:dgram';
import { FxType } from '../../domain/protocol/piS3.js';
import type { Logger } from '../log/logger.js';
import { encodeDrive, encodeFrame } from './codec.js';

export type CmdSend = {
  setTarget: (host: string | null) => void;
  sendDrive: (left: number, right: number, stopMode: number, flags?: number) => boolean;
  sendKeepalive: () => boolean;
  sendEstop: () => boolean;
  close: () => void;
};

export function createCmdSend(opts: { port: number; log: Logger }): CmdSend {
  const sock = dgram.createSocket('udp4');
  let seq = 1;
  let target: string | null = null;

  const send = (type: number, payload?: Buffer): boolean => {
    if (!target) {
      opts.log.error('CMD: нет IP S3');
      return false;
    }
    const frame = encodeFrame(type, seq++, payload ?? Buffer.alloc(0));
    sock.send(frame, opts.port, target);
    return true;
  };

  return {
    setTarget: (host) => {
      target = host;
    },
    sendDrive: (left, right, stopMode, flags = 0) => {
      const ok = send(FxType.drive, encodeDrive(left, right, stopMode, flags));
      if (ok) {
        opts.log.info(`DRIVE → ${target}:${opts.port} L=${left} R=${right} stop=${stopMode}`);
      }
      return ok;
    },
    sendKeepalive: () => send(FxType.keepalive),
    sendEstop: () => {
      const ok = send(FxType.estop);
      if (ok) opts.log.info(`ESTOP → ${target}:${opts.port}`);
      return ok;
    },
    close: () => {
      sock.close();
    },
  };
}
