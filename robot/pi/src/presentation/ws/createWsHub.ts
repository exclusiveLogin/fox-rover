/**
 * WS `/ws`: snapshot не чаще 20 Гц. Живой клиент = линк оператора.
 */

import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { SnapshotDto } from '../../application/queries/getSnapshot.js';
import { SESSION_COOKIE, readCookie, type SessionStore } from '../../application/auth/sessionStore.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export type WsHub = {
  clientCount: () => number;
  broadcast: (snap: SnapshotDto) => void;
  close: () => void;
};

export function createWsHub(opts: {
  server: Server;
  log: Logger;
  snapshot: () => SnapshotDto;
  sessions: SessionStore;
  onClients: (n: number) => void;
}): WsHub {
  const wss = new WebSocketServer({
    server: opts.server,
    path: '/ws',
    verifyClient: (info, done) => {
      const id = readCookie(info.req.headers.cookie, SESSION_COOKIE);
      done(opts.sessions.has(id), 401, 'auth');
    },
  });
  let lastSent = 0;

  const count = () => {
    let n = 0;
    for (const c of wss.clients) {
      if (c.readyState === 1) n += 1;
    }
    return n;
  };

  wss.on('connection', (sock: WebSocket) => {
    opts.log.info(`ws client +1 (${count()})`);
    sock.send(JSON.stringify(opts.snapshot()));
    opts.onClients(count());
    sock.on('close', () => {
      opts.log.info(`ws client -1 (${count()})`);
      opts.onClients(count());
    });
  });

  return {
    clientCount: count,
    broadcast: (snap) => {
      const now = Date.now();
      if (now - lastSent < 50) return;
      lastSent = now;
      const raw = JSON.stringify(snap);
      for (const c of wss.clients) {
        if (c.readyState === 1) c.send(raw);
      }
    },
    close: () => {
      wss.close();
    },
  };
}
