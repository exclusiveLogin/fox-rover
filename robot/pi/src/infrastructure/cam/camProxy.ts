/**
 * Прокси глаз: браузер → Pi → CAM :80/:81.
 * Нет адреса или плата молчит — 503, без выдуманного кадра.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { request as httpRequest } from 'node:http';
import type { PiConfig } from '../config/loadEnv.js';
import type { Logger } from '../log/logger.js';

export type CamStatus = {
  online: boolean;
  ip: string | null;
  led: boolean | null;
  stream_clients: number | null;
};

export function createCamProxy(opts: {
  config: PiConfig;
  log: Logger;
  camHost: () => string | null;
}) {
  let streamClients = 0;
  let lastLed: boolean | null = null;
  let online = false;

  const target = (): { host: string; http: number; stream: number } | null => {
    const host = opts.camHost();
    if (!host) return null;
    return { host, http: opts.config.camHttpPort, stream: opts.config.camStreamPort };
  };

  const status = (): CamStatus => ({
    online,
    ip: opts.camHost(),
    led: lastLed,
    stream_clients: streamClients,
  });

  const probe = async (): Promise<void> => {
    const t = target();
    if (!t) {
      online = false;
      lastLed = null;
      return;
    }
    try {
      const ver = await fetch(`http://${t.host}:${t.http}/api/version`, { signal: AbortSignal.timeout(1500) });
      online = ver.ok;
      if (!online) return;
      const led = await fetch(`http://${t.host}:${t.http}/led`, { signal: AbortSignal.timeout(1500) });
      if (led.ok) {
        const body = (await led.json()) as { on?: boolean };
        lastLed = Boolean(body.on);
      }
    } catch {
      online = false;
    }
  };

  const notifyClient = async (on: boolean): Promise<void> => {
    const t = target();
    if (!t) return;
    try {
      await fetch(`http://${t.host}:${t.http}/api/client`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ on }),
        signal: AbortSignal.timeout(1500),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      opts.log.error(`cam client: ${msg}`);
    }
  };

  const pipe = (
    req: IncomingMessage,
    res: ServerResponse,
    port: number,
    path: string,
    stream: boolean,
  ): void => {
    const t = target();
    if (!t) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'cam_offline' }));
      return;
    }
    const headers: Record<string, string> = {};
    if (req.headers['content-type']) headers['content-type'] = String(req.headers['content-type']);
    if (req.headers['content-length']) headers['content-length'] = String(req.headers['content-length']);
    const up = httpRequest(
      {
        host: t.host,
        port,
        path,
        method: req.method,
        headers,
      },
      (pr) => {
        if (stream) streamClients += 1;
        res.writeHead(pr.statusCode ?? 502, pr.headers);
        pr.pipe(res);
        pr.on('close', () => {
          if (stream) streamClients = Math.max(0, streamClients - 1);
        });
      },
    );
    up.on('error', (err) => {
      opts.log.error(`cam proxy: ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'cam_offline' }));
      } else {
        res.end();
      }
    });
    if (req.method === 'POST' || req.method === 'PUT') req.pipe(up);
    else up.end();
    /* 'close' у IncomingMessage срабатывает и после полного тела POST —
       destroy только если клиент оборвал соединение до конца ответа. */
    const abort = (): void => {
      if (!res.writableEnded) up.destroy();
    };
    req.on('aborted', abort);
    res.on('close', abort);
  };

  return { status, probe, notifyClient, pipe, target };
}

export type CamProxy = ReturnType<typeof createCamProxy>;
