import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadVision } from '../src/infrastructure/config/loadVision.js';

test('vision.json: каналы и invert читаются из конфига', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fox-vision-'));
  const path = join(dir, 'vision.json');
  writeFileSync(
    path,
    JSON.stringify({
      cam: { id: 'espcam', stream: '/cam/stream' },
      pan: {
        x: { channel: 2, min_deg: 10, max_deg: 170, home_deg: 80, invert: true },
        y: { channel: 3, min_deg: 20, max_deg: 160, home_deg: 70, invert: false },
      },
    }),
  );
  const cfg = loadVision(path);
  assert.equal(cfg.cam.stream, '/cam/stream');
  assert.equal(cfg.pan.x.channel, 2);
  assert.equal(cfg.pan.x.invert, true);
  assert.equal(cfg.pan.y.channel, 3);
  assert.equal(cfg.pan.y.home_deg, 70);
});
