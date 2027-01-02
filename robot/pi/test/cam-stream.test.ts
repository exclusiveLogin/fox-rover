/**
 * Стрим CAM: Pi — единственный клиент :81, раздача зрителям, стоп гасит upstream.
 * LED остаётся коротким запросом на :80.
 */

import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { test } from 'node:test';
import { createCamProxy } from '../src/infrastructure/cam/camProxy.js';
import { loadEnv } from '../src/infrastructure/config/loadEnv.js';
import { createLogger } from '../src/infrastructure/log/logger.js';

const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

async function waitUntil(pred: () => boolean, ms = 1500): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('timeout');
}

test('cam stream: два зрителя — один :81, стоп гасит линк, LED без потока', async () => {
  let camStreams = 0;
  let ledHits = 0;
  const http = createServer((req: IncomingMessage, res: ServerResponse) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/led') {
      ledHits += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ on: false }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const stream = createServer((req, res) => {
    camStreams += 1;
    res.writeHead(200, { 'content-type': 'multipart/x-mixed-replace;boundary=frame' });
    const tick = (): void => {
      if (res.writableEnded) return;
      res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${JPEG.length}\r\n\r\n`);
      res.write(JPEG);
      res.write('\r\n');
    };
    tick();
    const timer = setInterval(tick, 40);
    let gone = false;
    const done = (): void => {
      if (gone) return;
      gone = true;
      clearInterval(timer);
      camStreams = Math.max(0, camStreams - 1);
    };
    /* req 'close' у GET приходит сразу после заголовков — считаем обрыв по ответу/сокету. */
    res.on('close', done);
    req.socket.on('close', done);
  });

  const httpPort = await listen(http);
  const streamPort = await listen(stream);
  const proxy = createCamProxy({
    config: loadEnv({
      env: {
        FOX_CAM_HTTP_PORT: String(httpPort),
        FOX_CAM_STREAM_PORT: String(streamPort),
      },
    }),
    log: createLogger('[cam-stream]'),
    camHost: () => '127.0.0.1',
  });

  const pi = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/cam/stream') {
      proxy.pipe(req, res, streamPort, '/', true);
      return;
    }
    if (path === '/cam/led') {
      proxy.pipe(req, res, httpPort, '/led', false);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  const piPort = await listen(pi);

  try {
    const led = await fetch(`http://127.0.0.1:${piPort}/cam/led`);
    assert.equal(led.status, 200);
    assert.equal(ledHits, 1);
    assert.equal(camStreams, 0);

    const ac1 = new AbortController();
    const ac2 = new AbortController();
    const s1 = await fetch(`http://127.0.0.1:${piPort}/cam/stream`, { signal: ac1.signal });
    const s2 = await fetch(`http://127.0.0.1:${piPort}/cam/stream`, { signal: ac2.signal });
    assert.equal(s1.status, 200);
    assert.equal(s2.status, 200);
    const r1 = s1.body!.getReader();
    const r2 = s2.body!.getReader();
    const c1 = await r1.read();
    const c2 = await r2.read();
    assert.ok((c1.value?.length ?? 0) > 0);
    assert.ok((c2.value?.length ?? 0) > 0);
    await waitUntil(() => camStreams === 1);
    assert.equal(proxy.status().stream_clients, 2);

    ac1.abort();
    await r1.cancel().catch(() => undefined);
    await waitUntil(() => proxy.status().stream_clients === 1);
    assert.equal(camStreams, 1);

    ac2.abort();
    await r2.cancel().catch(() => undefined);
    await waitUntil(() => proxy.status().stream_clients === 0);
    await waitUntil(() => camStreams === 0);
    assert.equal(camStreams, 0);
  } finally {
    await close(pi);
    await close(http);
    await close(stream);
  }
});
