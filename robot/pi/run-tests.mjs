#!/usr/bin/env node
/** Запуск всех dist-test/test/*.test.js — без glob оболочки, нормально на Windows. */

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dir = join(root, 'dist-test', 'test');
const files = readdirSync(dir)
  .filter((n) => n.endsWith('.test.js'))
  .map((n) => join(dir, n));

if (!files.length) {
  console.error('нет dist-test/test/*.test.js');
  process.exit(1);
}

const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
