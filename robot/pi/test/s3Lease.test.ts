import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseLeases, resolveS3Host } from '../src/infrastructure/discovery/s3Lease.js';

test('leases: hostname fox-s3 и override важнее файла', () => {
  const text = '1700000000 1c:db:d4:74:7d:38 10.42.0.24 fox-s3\n1700000001 aa:bb 10.42.0.167 fox-cam\n';
  const leases = parseLeases(text);
  assert.equal(leases.length, 2);
  assert.equal(leases[0].hostname, 'fox-s3');

  const dir = mkdtempSync(join(tmpdir(), 'fox-leases-'));
  const path = join(dir, 'leases');
  writeFileSync(path, text, 'utf8');

  assert.equal(resolveS3Host({ hostname: 'fox-s3', cmdHost: '', leasesPath: path }), '10.42.0.24');
  assert.equal(
    resolveS3Host({ hostname: 'fox-s3', cmdHost: '10.42.0.99', leasesPath: path }),
    '10.42.0.99',
  );
});
