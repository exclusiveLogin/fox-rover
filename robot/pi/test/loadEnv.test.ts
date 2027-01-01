import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadEnv } from '../src/infrastructure/config/loadEnv.js';

test('loadEnv: defaults, файл, process перекрывает файл', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fox-pi-env-'));
  const envPath = join(dir, '.env');
  writeFileSync(envPath, 'FOX_PI_HTTP_PORT=8101\nFOX_S3_HOSTNAME=from-file\n', 'utf8');

  const fromFile = loadEnv({ envPath, env: {} });
  assert.equal(fromFile.httpPort, 8101);
  assert.equal(fromFile.s3Hostname, 'from-file');
  assert.equal(fromFile.udpCmdPort, 42001);

  const overridden = loadEnv({
    envPath,
    env: { FOX_PI_HTTP_PORT: '8102', FOX_S3_HOSTNAME: 'from-process' },
  });
  assert.equal(overridden.httpPort, 8102);
  assert.equal(overridden.s3Hostname, 'from-process');
});
