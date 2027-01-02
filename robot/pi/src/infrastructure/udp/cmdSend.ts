/**
 * Отправка команд Pi → S3 на UDP :42001.
 * Слайс 03: сырой DRIVE. Keepalive и estop — следующие слайсы.
 */

import dgram from 'node:dgram';
import { FxType } from '../../domain/protocol/piS3.js';
import type { Logger } from '../log/logger.js';
import { encodeDrive, encodeFrame } from './codec.js';

export type CmdSend = {
  setTarget: (host: string | null) => void;
  sendDrive: (left: number, right: number, stopMode: number, flags?: number) => boolean;
  close: () => void;
};

export function createCmdSend(opts: { port: number; log: Logger }): CmdSend {
  const sock = dgram.createSocket('udp4');
  let seq = 1;
  let target: string | null = null;

  return {
    setTarget: (host) => {
      target = host;
    },
    sendDrive: (left, right, stopMode, flags = 0) => {
      if (!target) {
        opts.log.error('DRIVE: нет IP S3');
        return false;
      }
      const frame = encodeFrame(FxType.drive, seq++, encodeDrive(left, right, stopMode, flags));
      sock.send(frame, opts.port, target);
      opts.log.info(`DRIVE → ${target}:${opts.port} L=${left} R=${right} stop=${stopMode}`);
      return true;
    },
    close: () => {
      sock.close();
    },
  };
}
