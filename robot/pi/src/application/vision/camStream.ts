/**
 * Поток камеры: прокси MJPEG/фото/LED. CamEye держит этот объект, не сырой proxy.
 * Стрим — один upstream CAM на всех зрителей Pi; фото и LED — короткие запросы.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CamProxy, CamStatus } from '../../infrastructure/cam/camProxy.js';

export class CamStream {
  constructor(
    readonly path: string,
    private readonly proxy: CamProxy,
  ) {}

  status(): CamStatus {
    return this.proxy.status();
  }

  probe(): Promise<void> {
    return this.proxy.probe();
  }

  notifyClient(on: boolean): Promise<void> {
    return this.proxy.notifyClient(on);
  }

  target(): ReturnType<CamProxy['target']> {
    return this.proxy.target();
  }

  pipe(
    req: IncomingMessage,
    res: ServerResponse,
    port: number,
    path: string,
    stream: boolean,
  ): void {
    this.proxy.pipe(req, res, port, path, stream);
  }
}
