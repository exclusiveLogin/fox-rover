#!/usr/bin/env node
/**
 * Fake /api/devices для DoD: платы OTA + Pi Git. Чип включается через POST /debug/must.
 */

import { createServer } from 'node:http';

const port = Number(process.env.FOX_DEVICES_PORT ?? 18090);
const host = process.env.FOX_DEVICES_BIND ?? '127.0.0.1';

let must = false;
let piMust = false;

function json(res, body, code = 200) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function pi() {
  return {
    id: 'pi',
    kind: 'git',
    name: 'Raspberry Pi 3B+ · голова',
    chip: null,
    role: 'голова',
    hostname: 'foxpi',
    desc: 'Raspberry Pi 3B+: мозг Node.js :8100, nginx :8080, точка fox-rover, Git pull.',
    online: true,
    brain_online: true,
    ip: '10.42.0.1',
    version: piMust ? 'aaaaaaa' : 'bbbbbbb',
    latest_version: 'bbbbbbb',
    up_to_date: !piMust,
    must_upd: piMust,
    branch: 'main',
    commit: piMust ? 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' : 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    subject: 'fake pi',
    upstream: 'origin/main',
    ahead: 0,
    behind: piMust ? 1 : 0,
    dirty: false,
    dirty_files: 0,
    git_error: null,
    checked_at: '2027-01-02T11:00:00+0300',
    host: { cpu_pct: 12.5, mem_pct: 41.0, disk_pct: 33.0, temp_c: 48.2, load1: 0.4 },
    brain: { online: true, uptime_s: 120, heap_kb: 18000, state: 'idle' },
    attempt: null,
    util: [
      { t: 1, cpu_pct: 10, mem_pct: 40, heap_kb: 17000 },
      { t: 2, cpu_pct: 12.5, mem_pct: 41, heap_kb: 18000 },
    ],
    log: [{ at: '2027-01-02T11:00:00+0300', text: 'fetch fake' }],
  };
}

function devices() {
  const rover = {
    id: 'rover',
    kind: 'ota',
    name: 'ESP32-S3',
    chip: 'esp32s3',
    role: 'спинной мозг',
    hostname: 'fox-s3',
    desc: 'ESP32-S3: гусеницы, link guard, UDP, OTA.',
    online: true,
    version: must ? '0.2.4' : '0.2.5',
    latest_version: '0.2.5',
    must_upd: must,
    attempt: null,
    rssi: -52,
    heap_kb: 180,
    util: [
      { t: 1, heap_kb: 176, rssi: -54 },
      { t: 2, heap_kb: 180, rssi: -52 },
    ],
    log: [{ at: '2027-01-02T11:00:00+0300', text: 'онлайн fake' }],
  };
  const cam = {
    id: 'cam',
    kind: 'ota',
    name: 'ESP32-CAM',
    chip: 'esp32cam',
    role: 'глаза',
    hostname: 'fox-cam',
    desc: 'ESP32-CAM: MJPEG, фото, LED.',
    online: true,
    version: '0.2.0',
    latest_version: '0.2.0',
    must_upd: false,
    attempt: null,
    rssi: null,
    led: false,
    stream_clients: 0,
    util: [
      { t: 1, heap_kb: null, rssi: null },
      { t: 2, heap_kb: null, rssi: null },
    ],
    log: [],
  };
  return { devices: [pi(), rover, cam] };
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
      ip: found.ip ?? '127.0.0.1',
      partition: found.kind === 'git' ? null : 'ota_0',
      up_to_date: found.up_to_date ?? !found.must_upd,
      firmware: { available: true, version: found.latest_version, size: 1 },
      checked_at: found.checked_at ?? null,
    });
    return;
  }
  if (req.method === 'POST' && path === '/debug/must') {
    must = true;
    json(res, { ok: true, must });
    return;
  }
  if (req.method === 'POST' && path === '/debug/pi-must') {
    piMust = true;
    json(res, { ok: true, piMust });
    return;
  }
  if (req.method === 'POST' && path.startsWith('/api/device/') && (path.endsWith('/update') || path.endsWith('/check'))) {
    json(res, { ok: true });
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(port, host, () => {
  console.log(`fake-devices http://${host}:${port}`);
});
