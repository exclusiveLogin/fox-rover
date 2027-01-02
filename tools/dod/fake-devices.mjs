#!/usr/bin/env node
/**
 * Fake /api/devices для DoD пульта: чип OTA включается через POST /debug/must.
 */

import { createServer } from 'node:http';

const port = Number(process.env.FOX_DEVICES_PORT ?? 18090);
const host = process.env.FOX_DEVICES_BIND ?? '127.0.0.1';

let must = false;

function json(res, body) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function devices() {
  const rover = {
    id: 'rover',
    name: 'ESP32-S3',
    online: true,
    version: must ? '0.2.3' : '0.2.4',
    latest_version: '0.2.4',
    must_upd: must,
    attempt: null,
  };
  const cam = {
    id: 'cam',
    name: 'ESP32-CAM',
    online: true,
    version: '0.2.0',
    latest_version: '0.2.0',
    must_upd: false,
    attempt: null,
  };
  return { devices: [rover, cam] };
}

createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (req.method === 'GET' && path === '/api/devices') {
    json(res, devices());
    return;
  }
  if (req.method === 'GET' && path.startsWith('/api/device/')) {
    const id = path.split('/')[3];
    const found = devices().devices.find((d) => d.id === id);
    if (!found) {
      res.writeHead(404);
      res.end();
      return;
    }
    json(res, {
      ...found,
      ip: '127.0.0.1',
      partition: 'ota_0',
      up_to_date: !found.must_upd,
      firmware: { available: true, version: found.latest_version, size: 1 },
      checked_at: null,
    });
    return;
  }
  if (req.method === 'POST' && path === '/debug/must') {
    must = true;
    json(res, { ok: true, must });
    return;
  }
  if (req.method === 'POST' && path.startsWith('/api/device/') && path.endsWith('/update')) {
    json(res, { ok: true });
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(port, host, () => {
  console.log(`fake-devices http://${host}:${port}`);
});
