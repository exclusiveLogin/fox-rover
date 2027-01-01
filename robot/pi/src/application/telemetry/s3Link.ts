/**
 * Состояние линка S3 на Pi: последний HELLO/TELEM.
 * Слайс 02 только принимает и логирует, команд хода ещё нет.
 */

import type { HelloPayload, TelemPayload } from '../../domain/protocol/piS3.js';

export type S3LinkState = {
  s3Host: string | null;
  hello: HelloPayload | null;
  telem: TelemPayload | null;
  lastTelemAt: number | null;
  helloCount: number;
  telemCount: number;
  rxErr: number;
};

export function emptyS3Link(): S3LinkState {
  return {
    s3Host: null,
    hello: null,
    telem: null,
    lastTelemAt: null,
    helloCount: 0,
    telemCount: 0,
    rxErr: 0,
  };
}
