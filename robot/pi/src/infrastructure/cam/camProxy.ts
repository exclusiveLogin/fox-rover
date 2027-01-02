/**
 * Прокси глаз: браузер → Pi → CAM :80/:81.
 * Нет адреса или плата молчит — 503, без выдуманного кадра.
 * Стрим: Pi — единственный клиент CAM. Пока есть зрители /cam/stream,
 * держим один upstream :81 и раздаём кадры. Последний зритель ушёл — рвём :81.
 * LED/фото — короткие запросы на :80, без удержания потока.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { request as httpRequest, type ClientRequest } from 'node:http';
import type { PiConfig } from '../config/loadEnv.js';
import type { Logger } from '../log/logger.js';

export type CamStatus = {
  online: boolean;
  ip: string | null;
  led: boolean | null;
  stream_clients: number | null;
};

type StreamHead = {
  status: number;
  type: string;
};

export function createCamProxy(opts: {
  config: PiConfig;
  log: Logger;
  camHost: () => string | null;
}) {
  let lastLed: boolean | null = null;
  let online = false;
  /** Последний флаг пульта: CAM после ребута снова должна войти в режим фонарика. */
  let wantClient = false;

  /** Зрители Pi. CAM видит только наш upstream. */
  const viewers = new Set<ServerResponse>();
  let upReq: ClientRequest | null = null;
  let upRes: IncomingMessage | null = null;
  let upHead: StreamHead | null = null;
  let upGen = 0;

  const target = (): { host: string; http: number; stream: number } | null => {
    const host = opts.camHost();
    if (!host) return null;
    return { host, http: opts.config.camHttpPort, stream: opts.config.camStreamPort };
  };

  const status = (): CamStatus => ({
    online,
    ip: opts.camHost(),
    led: lastLed,
    stream_clients: viewers.size,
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
      await sendClient(wantClient);
    } catch {
      online = false;
    }
  };

  const sendClient = async (on: boolean): Promise<void> => {
    const t = target();
    if (!t) return;
    try {
      const res = await fetch(`http://${t.host}:${t.http}/api/client`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ on }),
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) opts.log.error(`cam client: HTTP ${res.status}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      opts.log.error(`cam client: ${msg}`);
    }
  };

  const notifyClient = async (on: boolean): Promise<void> => {
    wantClient = on;
    await sendClient(on);
  };

  const failJson = (res: ServerResponse, code: number, error: string): void => {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error }));
  };

  /** Рвём CAM :81. Вызывать только когда зрителей нет или upstream умер. */
  const dropUpstream = (): void => {
    upGen += 1;
    const req = upReq;
    const res = upRes;
    upReq = null;
    upRes = null;
    upHead = null;
    res?.destroy();
    req?.destroy();
  };

  const writeHeadTo = (res: ServerResponse, head: StreamHead): void => {
    if (res.headersSent || res.writableEnded) return;
    res.writeHead(head.status, {
      'content-type': head.type,
      'cache-control': 'no-store',
      connection: 'close',
    });
  };

  const endViewers = (): void => {
    for (const res of [...viewers]) {
      viewers.delete(res);
      if (!res.writableEnded) res.end();
    }
  };

  const fanout = (chunk: Buffer): void => {
    let blocked = false;
    for (const res of viewers) {
      if (res.writableEnded) continue;
      const ok = res.write(chunk);
      if (!ok) blocked = true;
    }
    if (blocked) upRes?.pause();
  };

  const resumeIfReady = (): void => {
    if (!upRes || upRes.readableEnded) return;
    for (const res of viewers) {
      if (!res.writableEnded && res.writableNeedDrain) return;
    }
    upRes.resume();
  };

  const startUpstream = (): void => {
    if (upReq) return;
    const t = target();
    if (!t) {
      for (const res of [...viewers]) failJson(res, 503, 'cam_offline');
      viewers.clear();
      return;
    }
    const gen = ++upGen;
    const req = httpRequest(
      {
        host: t.host,
        port: t.stream,
        path: '/',
        method: 'GET',
      },
      (pr) => {
        if (gen !== upGen) {
          pr.destroy();
          return;
        }
        upRes = pr;
        upHead = {
          status: pr.statusCode ?? 502,
          type: String(pr.headers['content-type'] ?? 'multipart/x-mixed-replace;boundary=frame'),
        };
        for (const res of viewers) writeHeadTo(res, upHead);
        pr.on('data', (chunk: Buffer) => {
          if (gen !== upGen) return;
          fanout(chunk);
        });
        pr.on('end', () => {
          if (gen !== upGen) return;
          dropUpstream();
          endViewers();
        });
        pr.on('error', (err) => {
          if (gen !== upGen) return;
          opts.log.error(`cam stream: ${err.message}`);
          dropUpstream();
          endViewers();
        });
      },
    );
    upReq = req;
    req.on('error', (err) => {
      if (gen !== upGen) return;
      opts.log.error(`cam stream: ${err.message}`);
      for (const res of [...viewers]) failJson(res, 503, 'cam_offline');
      viewers.clear();
      dropUpstream();
    });
    req.end();
  };

  const leave = (res: ServerResponse): void => {
    if (!viewers.delete(res)) return;
    if (viewers.size === 0) dropUpstream();
  };

  /** Один зритель /cam/stream. Первый поднимает CAM :81, последний гасит. */
  const attachStream = (req: IncomingMessage, res: ServerResponse): void => {
    const t = target();
    if (!t) {
      failJson(res, 503, 'cam_offline');
      return;
    }
    viewers.add(res);
    const gone = (): void => leave(res);
    /* req 'close' у GET срабатывает сразу после заголовков — не брать.
       Обрыв зрителя виден по aborted и по close ответа. */
    req.on('aborted', gone);
    res.on('close', gone);
    res.on('drain', resumeIfReady);
    if (upHead) writeHeadTo(res, upHead);
    startUpstream();
  };

  const pipeShort = (
    req: IncomingMessage,
    res: ServerResponse,
    port: number,
    path: string,
  ): void => {
    const t = target();
    if (!t) {
      failJson(res, 503, 'cam_offline');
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
        res.writeHead(pr.statusCode ?? 502, pr.headers);
        pr.pipe(res);
      },
    );
    up.on('error', (err) => {
      opts.log.error(`cam proxy: ${err.message}`);
      failJson(res, 503, 'cam_offline');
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

  const pipe = (
    req: IncomingMessage,
    res: ServerResponse,
    port: number,
    path: string,
    stream: boolean,
  ): void => {
    if (stream) {
      attachStream(req, res);
      return;
    }
    pipeShort(req, res, port, path);
  };

  return { status, probe, notifyClient, pipe, target };
}

export type CamProxy = ReturnType<typeof createCamProxy>;
