/**
 * HTTP presentation. Слайс 01: только GET /health.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { HealthDto } from '../../application/queries/getHealth.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export type HttpDeps = {
  getHealth: () => HealthDto;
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

export function createHttpServer(deps: HttpDeps): Server {
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/';
    const path = url.split('?')[0];

    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, deps.getHealth());
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });
}
