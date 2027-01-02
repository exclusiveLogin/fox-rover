#!/usr/bin/env node
/**
 * Fake ESP-CAM: version, photo JPEG, LED, client, MJPEG :streamPort.
 */

import { createServer } from 'node:http';

const httpPort = Number(process.env.FOX_FAKE_CAM_HTTP ?? 18080);
const streamPort = Number(process.env.FOX_FAKE_CAM_STREAM ?? 18081);
const host = process.env.FOX_FAKE_CAM_BIND ?? '127.0.0.1';

// минимальный JPEG 1×1
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

let led = false;
let client = false;
let streams = 0;

function json(res, body) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (req.method === 'GET' && path === '/api/version') {
    json(res, { name: 'fox_rover_cam', version: '0.2.0', chip: 'esp32' });
    return;
  }
  if (req.method === 'GET' && path === '/photo') {
    res.writeHead(200, { 'content-type': 'image/jpeg' });
    res.end(JPEG);
    return;
  }
  if (req.method === 'GET' && path === '/led') {
    json(res, { on: led });
    return;
  }
  if (req.method === 'POST' && path === '/led') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      led = Boolean(body.on);
      json(res, { on: led });
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'bad_json' }));
    }
    return;
  }
  if (req.method === 'POST' && path === '/led/toggle') {
    led = !led;
    json(res, { on: led });
    return;
  }
  if (req.method === 'GET' && path === '/debug/streams') {
    json(res, { n: streams });
    return;
  }
  if (req.method === 'POST' && path === '/api/client') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const next = Boolean(body.on);
    if (next && !client) led = false;
    client = next;
    json(res, { ok: true, on: client });
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(httpPort, host);

createServer((req, res) => {
  streams += 1;
  res.writeHead(200, {
    'content-type': 'multipart/x-mixed-replace;boundary=frame',
    'cache-control': 'no-store',
  });
  const tick = () => {
    if (res.writableEnded) return;
    res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${JPEG.length}\r\n\r\n`);
    res.write(JPEG);
    res.write('\r\n');
  };
  tick();
  const timer = setInterval(tick, 80);
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    clearInterval(timer);
    streams = Math.max(0, streams - 1);
  };
  res.on('close', done);
  req.socket.on('close', done);
}).listen(streamPort, host);

console.log(`fake-cam http://${host}:${httpPort} stream :${streamPort}`);
