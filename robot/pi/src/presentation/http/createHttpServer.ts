/**
 * HTTP presentation.
 * GET /health; слайс 03: POST /drive {left,right,stop_mode} — сырой кадр на S3.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { HealthDto } from '../../application/queries/getHealth.js';
import type { TelemPayload } from '../../domain/protocol/piS3.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export type DriveRaw = {
  left: number;
  right: number;
  stop_mode: number;
};

export type HttpDeps = {
  getHealth: () => HealthDto;
  getTelem?: () => TelemPayload | null;
  applyDrive?: (cmd: DriveRaw) => { ok: boolean; error?: string };
  log: Logger;
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createHttpServer(deps: HttpDeps): Server {
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/';
    const path = url.split('?')[0];

    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, deps.getHealth());
      return;
    }

    if (req.method === 'GET' && path === '/telem' && deps.getTelem) {
      sendJson(res, 200, { ok: true, telem: deps.getTelem() });
      return;
    }

    if (req.method === 'POST' && path === '/drive' && deps.applyDrive) {
      void readBody(req)
        .then((raw) => {
          let body: Partial<DriveRaw> = {};
          try {
            body = raw ? (JSON.parse(raw) as Partial<DriveRaw>) : {};
          } catch {
            sendJson(res, 400, { ok: false, error: 'bad_json' });
            return;
          }
          const cmd: DriveRaw = {
            left: Number(body.left ?? 0),
            right: Number(body.right ?? 0),
            stop_mode: Number(body.stop_mode ?? 0) ? 1 : 0,
          };
          const result = deps.applyDrive!(cmd);
          sendJson(res, result.ok ? 200 : 503, result.ok ? { ok: true, ...cmd } : result);
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          deps.log.error(`POST /drive: ${msg}`);
          sendJson(res, 500, { ok: false, error: 'drive_failed' });
        });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });
}
