/**
 * Глаз: камера из конфига, привязанная к своему потоку.
 */

import type { CamBind } from '../../infrastructure/config/loadVision.js';
import type { CamStatus } from '../../infrastructure/cam/camProxy.js';
import type { CamStream } from './camStream.js';

export class CamEye {
  constructor(
    readonly bind: CamBind,
    readonly stream: CamStream,
  ) {}

  get id(): string {
    return this.bind.id;
  }

  status(): CamStatus {
    return this.stream.status();
  }
}
