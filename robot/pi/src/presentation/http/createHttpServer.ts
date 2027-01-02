/**
 * HTTP presentation.
 * Health, session/login, telem, drive, snapshot.
 * Команды пульта без сессии закрыты (слайс 07).
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { HealthDto } from '../../application/queries/getHealth.js';
import type { DriveOut } from '../../application/drive/driveService.js';
import type { SnapshotDto } from '../../application/queries/getSnapshot.js';
import type { TelemPayload } from '../../domain/protocol/piS3.js';
import type { Logger } from '../../infrastructure/log/logger.js';
import { clientIp, isTrustedIp, localHostIps } from '../../infrastructure/auth/clientIp.js';
import {
  SESSION_COOKIE,
  readCookie,
  type SessionStore,
} from '../../application/auth/sessionStore.js';
import type { PiConfig } from '../../infrastructure/config/loadEnv.js';
import type { CamStream } from '../../application/vision/camStream.js';

export type DriveRaw = {
  left: number;
  right: number;
  stop_mode: number;
};

export type HttpDeps = {
  getHealth: () => HealthDto;
  getTelem?: () => TelemPayload | null;
  getDrive?: () => DriveOut;
  getSnapshot?: () => SnapshotDto;
  applyDrive?: (cmd: DriveRaw) => { ok: boolean; error?: string };
  driveXY?: (x: number, y: number) => { ok: boolean; error?: string; out?: DriveOut };
  stop?: () => { ok: boolean; error?: string };
  setStopMode?: (mode: number) => { ok: boolean; error?: string };
  jog?: (side: 'left' | 'right', dir: number) => { ok: boolean; error?: string; out?: DriveOut };
  demoStart?: () => { ok: boolean; error?: string };
  demoStop?: () => { ok: boolean; error?: string };
  setLink?: (up: boolean) => { ok: boolean; state: string };
  estop?: () => { ok: boolean; error?: string };
  getPan?: () => {
    deg: number;
    x: number;
    y: number;
    target: number;
    target_x: number;
    target_y: number;
    speed: number;
    moving: boolean;
    fake: boolean;
  };
  setPan?: (body: { deg?: number; x?: number; y?: number; speed?: number }) => {
    ok: boolean;
    error?: string;
    pan?: unknown;
  };
  getSettings?: () => unknown;
  setSettings?: (body: Record<string, unknown>) => { ok: boolean; error?: string; settings?: unknown };
  setLidarLinear?: (enabled: boolean) => { ok: boolean; linear?: unknown };
  /** Поток выбранной камеры. Getter, потому что Vision пересобирается при I2C. */
  getCamStream?: () => CamStream;
  config: PiConfig;
  sessions: SessionStore;
  log: Logger;
};

function sendJson(res: ServerResponse, status: number, body: unknown, extra?: Record<string, string>): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extra,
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

function parseJson(raw: string): Record<string, unknown> | null {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function sessionId(req: IncomingMessage): string | undefined {
  return readCookie(req.headers.cookie, SESSION_COOKIE);
}

function cookieHeader(id: string): string {
  return `${SESSION_COOKIE}=${id}; HttpOnly; Path=/; SameSite=Lax`;
}

export function createHttpServer(deps: HttpDeps): Server {
  const localIps = localHostIps();

  const trustedOf = (req: IncomingMessage): boolean =>
    isTrustedIp(clientIp(req), {
      trustCidr: deps.config.trustCidr,
      trustLocal: deps.config.trustLocal,
      localIps,
    });

  const authed = (req: IncomingMessage): boolean => {
    const id = sessionId(req);
    if (!deps.sessions.has(id)) return false;
    deps.sessions.touch(id);
    return true;
  };

  const deny = (res: ServerResponse): void => {
    sendJson(res, 401, { ok: false, error: 'auth' });
  };

  const denyControl = (res: ServerResponse): void => {
    sendJson(res, 403, { ok: false, error: 'not_control' });
  };

  const rankValue = (r: string | null | undefined): number =>
    r === 'admin' ? 2 : r === 'user' ? 1 : 0;

  /** Состояние управления для текущей сессии: control | view. */
  const controlInfo = (req: IncomingMessage) => {
    const id = sessionId(req);
    const cur = deps.sessions.control();
    const meRank = deps.sessions.rank(id);
    return {
      ok: true,
      users: deps.sessions.count(),
      mode: cur && cur.id === id ? 'control' : 'view',
      rank: meRank ?? null,
      owner_rank: cur ? cur.rank : null,
      can_take: Boolean(meRank && cur && cur.id !== id && rankValue(meRank) >= rankValue(cur.rank)),
    };
  };

  const isOwner = (req: IncomingMessage): boolean => {
    const id = sessionId(req);
    if (!id || !deps.sessions.has(id)) return false;
    const cur = deps.sessions.control();
    return Boolean(cur && cur.id === id);
  };

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '/';
    const path = url.split('?')[0];

    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, deps.getHealth());
      return;
    }

    if (req.method === 'GET' && path === '/api/session') {
      sendJson(res, 200, {
        ok: true,
        trusted: trustedOf(req),
        authenticated: authed(req),
      });
      return;
    }

    if (req.method === 'POST' && path === '/api/login') {
      void readBody(req)
        .then((raw) => {
          const body = parseJson(raw);
          if (!body) {
            sendJson(res, 400, { ok: false, error: 'bad_json' });
            return;
          }
          const trusted = trustedOf(req);
          if (!trusted) {
            const user = String(body.user ?? '');
            const password = String(body.password ?? '');
            if (user !== deps.config.uiUser || password !== deps.config.uiPassword) {
              sendJson(res, 401, { ok: false, error: 'denied' });
              return;
            }
          }
          const id = deps.sessions.create(trusted ? 'user' : 'admin');
          sendJson(res, 200, { ok: true, trusted }, { 'set-cookie': cookieHeader(id) });
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          deps.log.error(`POST /api/login: ${msg}`);
          sendJson(res, 500, { ok: false, error: 'login_failed' });
        });
      return;
    }

    if (req.method === 'POST' && path === '/api/logout') {
      deps.sessions.drop(sessionId(req));
      sendJson(res, 200, { ok: true }, { 'set-cookie': `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0` });
      return;
    }

    if (req.method === 'GET' && path === '/api/control') {
      if (!authed(req)) {
        deny(res);
        return;
      }
      sendJson(res, 200, controlInfo(req));
      return;
    }

    if (req.method === 'POST' && path === '/api/control/take') {
      if (!authed(req)) {
        deny(res);
        return;
      }
      if (!deps.sessions.take(sessionId(req))) {
        sendJson(res, 403, { ...controlInfo(req), ok: false, error: 'control_denied' });
        return;
      }
      sendJson(res, 200, controlInfo(req));
      return;
    }

    /* Управление отдаём только владельцу: наблюдатель (view) команды не шлёт. */
    const mutatingPaths = new Set([
      '/drive',
      '/stop',
      '/stop-mode',
      '/jog',
      '/demo/start',
      '/demo/stop',
      '/estop',
      '/link',
      '/pan',
      '/api/settings',
      '/api/lidar/linear',
      '/cam/led',
      '/cam/led/toggle',
    ]);
    const getAllowed = new Set(['/drive', '/pan', '/cam/led']);
    if (
      mutatingPaths.has(path) &&
      !(getAllowed.has(path) && req.method === 'GET') &&
      authed(req) &&
      !isOwner(req)
    ) {
      denyControl(res);
      return;
    }

    if (req.method === 'GET' && path === '/telem' && deps.getTelem) {
      sendJson(res, 200, { ok: true, telem: deps.getTelem() });
      return;
    }

    if (req.method === 'GET' && path === '/drive' && deps.getDrive) {
      sendJson(res, 200, { ok: true, drive: deps.getDrive() });
      return;
    }

    if (req.method === 'GET' && path === '/snapshot' && deps.getSnapshot) {
      sendJson(res, 200, deps.getSnapshot());
      return;
    }

    if (req.method === 'GET' && path === '/pan' && deps.getPan) {
      sendJson(res, 200, { ok: true, pan: deps.getPan() });
      return;
    }

    if (path === '/api/settings' && deps.getSettings) {
      if (!authed(req)) {
        deny(res);
        return;
      }
      if (req.method === 'GET') {
        sendJson(res, 200, { ok: true, settings: deps.getSettings() });
        return;
      }
      if (req.method === 'POST' && deps.setSettings) {
        void readBody(req)
          .then((raw) => {
            const body = parseJson(raw);
            if (!body) {
              sendJson(res, 400, { ok: false, error: 'bad_json' });
              return;
            }
            const result = deps.setSettings!(body);
            sendJson(res, result.ok ? 200 : 400, result);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            deps.log.error(`POST /api/settings: ${msg}`);
            sendJson(res, 500, { ok: false, error: 'settings_failed' });
          });
        return;
      }
    }

    if (path === '/api/lidar/linear' && deps.setLidarLinear) {
      if (!authed(req)) {
        deny(res);
        return;
      }
      if (req.method === 'POST') {
        void readBody(req)
          .then((raw) => {
            const body = parseJson(raw);
            if (!body) {
              sendJson(res, 400, { ok: false, error: 'bad_json' });
              return;
            }
            sendJson(res, 200, deps.setLidarLinear!(Boolean(body.enabled)));
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            deps.log.error(`POST /api/lidar/linear: ${msg}`);
            sendJson(res, 500, { ok: false, error: 'lidar_failed' });
          });
        return;
      }
    }

    const camStream = deps.getCamStream?.();
    if (camStream && (path === camStream.path || path.startsWith('/cam/'))) {
      if (!authed(req)) {
        deny(res);
        return;
      }
      const t = camStream.target();
      if (path === camStream.path && req.method === 'GET') {
        camStream.pipe(req, res, t?.stream ?? deps.config.camStreamPort, '/', true);
        return;
      }
      if (path === '/cam/photo' && req.method === 'GET') {
        camStream.pipe(req, res, t?.http ?? deps.config.camHttpPort, '/photo', false);
        return;
      }
      if (path === '/cam/led' && (req.method === 'GET' || req.method === 'POST')) {
        camStream.pipe(req, res, t?.http ?? deps.config.camHttpPort, '/led', false);
        return;
      }
      if (path === '/cam/led/toggle' && req.method === 'POST') {
        camStream.pipe(req, res, t?.http ?? deps.config.camHttpPort, '/led/toggle', false);
        return;
      }
    }

    const guarded = new Set([
      '/drive',
      '/stop',
      '/stop-mode',
      '/jog',
      '/demo/start',
      '/demo/stop',
      '/estop',
      '/link',
      '/pan',
    ]);
    if (guarded.has(path) && !authed(req)) {
      deny(res);
      return;
    }

    if (req.method === 'POST' && path === '/drive' && (deps.driveXY || deps.applyDrive)) {
      void readBody(req)
        .then((raw) => {
          const body = parseJson(raw);
          if (!body) {
            sendJson(res, 400, { ok: false, error: 'bad_json' });
            return;
          }
          if (body.x !== undefined || body.y !== undefined) {
            const result = deps.driveXY!(Number(body.x ?? 0), Number(body.y ?? 0));
            sendJson(res, result.ok ? 200 : 503, result);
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

    const postEmpty = (
      route: string,
      fn: (() => { ok: boolean; error?: string }) | undefined,
    ): boolean => {
      if (req.method === 'POST' && path === route && fn) {
        const result = fn();
        sendJson(res, result.ok ? 200 : 503, result);
        return true;
      }
      return false;
    };

    if (postEmpty('/stop', deps.stop)) return;
    if (postEmpty('/demo/start', deps.demoStart)) return;
    if (postEmpty('/demo/stop', deps.demoStop)) return;
    if (postEmpty('/estop', deps.estop)) return;

    if (req.method === 'POST' && path === '/stop-mode' && deps.setStopMode) {
      void readBody(req).then((raw) => {
        const body = parseJson(raw);
        if (!body) {
          sendJson(res, 400, { ok: false, error: 'bad_json' });
          return;
        }
        const result = deps.setStopMode!(Number(body.stop_mode ?? 0));
        sendJson(res, result.ok ? 200 : 503, result);
      });
      return;
    }

    if (req.method === 'POST' && path === '/jog' && deps.jog) {
      void readBody(req).then((raw) => {
        const body = parseJson(raw);
        if (!body) {
          sendJson(res, 400, { ok: false, error: 'bad_json' });
          return;
        }
        const side = body.side === 'right' ? 'right' : 'left';
        const result = deps.jog!(side, Number(body.dir ?? 1));
        sendJson(res, result.ok ? 200 : 503, result);
      });
      return;
    }

    if (req.method === 'POST' && path === '/pan' && deps.setPan) {
      void readBody(req)
        .then((raw) => {
          const body = parseJson(raw);
          if (!body) {
            sendJson(res, 400, { ok: false, error: 'bad_json' });
            return;
          }
          const speed = body.speed === undefined ? undefined : Number(body.speed);
          const num = (v: unknown): number | undefined =>
            v === undefined || v === null || v === '' ? undefined : Number(v);
          const result = deps.setPan!({
            deg: num(body.deg),
            x: num(body.x),
            y: num(body.y),
            speed,
          });
          sendJson(res, result.ok ? 200 : 503, result);
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          deps.log.error(`POST /pan: ${msg}`);
          sendJson(res, 500, { ok: false, error: 'pan_failed' });
        });
      return;
    }

    if (req.method === 'POST' && path === '/link' && deps.setLink) {
      void readBody(req)
        .then((raw) => {
          const body = parseJson(raw);
          if (!body) {
            sendJson(res, 400, { ok: false, error: 'bad_json' });
            return;
          }
          sendJson(res, 200, deps.setLink!(Boolean(body.up)));
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          deps.log.error(`POST /link: ${msg}`);
          sendJson(res, 500, { ok: false, error: 'link_failed' });
        });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });
}
