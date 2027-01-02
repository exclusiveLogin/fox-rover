import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  normalizeSettings,
  saveSettings,
} from '../src/application/settings/settingsStore.js';

test('settings: clamp expo/limit и persist файла', () => {
  const bad = normalizeSettings({ expo: 4, expo_x: -4, limit: -1, pan_speed: 2 });
  assert.equal(bad.expo, 1);
  assert.equal(bad.expo_x, -1);
  assert.equal(bad.limit, 0);
  assert.equal(bad.pan_speed, 30);

  const dir = mkdtempSync(join(tmpdir(), 'fox-settings-'));
  const path = join(dir, 'settings.json');
  saveSettings({ ...DEFAULT_SETTINGS, expo: 0.5, expo_y: -0.2, pan_speed: 700 }, path);
  const loaded = loadSettings(path);
  assert.equal(loaded.expo, 0.5);
  assert.equal(loaded.expo_y, -0.2);
  assert.equal(loaded.pan_speed, 700);
});
