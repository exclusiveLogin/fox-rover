/**
 * Настройки хода на Pi. Тема и масштаб стика живут в браузере.
 * Файл рядом с пакетом, в git не кладём.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { piPackageRoot } from '../../infrastructure/config/loadEnv.js';
import { DEFAULT_MIXER, type MixerConfig } from '../../domain/drive/mixer.js';
import { PAN_DEFAULT_SPEED, clampSpeed } from '../../domain/servo/pan.js';

export type DriveSettings = {
  expo: number;
  expo_x: number;
  expo_y: number;
  deadzone: number;
  limit: number;
  pan_speed: number;
  osd: boolean;
  scene: Record<string, number>;
  motion: Record<string, number>;
  poi: Record<string, number>;
};

export const DEFAULT_SETTINGS: DriveSettings = {
  expo: DEFAULT_MIXER.expo,
  expo_x: DEFAULT_MIXER.expo_x,
  expo_y: DEFAULT_MIXER.expo_y,
  deadzone: DEFAULT_MIXER.deadzone,
  limit: DEFAULT_MIXER.limit,
  pan_speed: PAN_DEFAULT_SPEED,
  osd: true,
  scene: {
    canny_low: 40,
    canny_high: 120,
    hough_thresh: 40,
    hough_min_len: 30,
    hough_max_gap: 12,
    horizon_deg: 18,
    wall_tol: 16,
    smooth: 3,
    interval_ms: 100,
  },
  motion: { thresh: 25, min_area: 80, blur: 5, dilate: 2 },
  poi: {
    min_frames: 3,
    radius: 24,
    hold: 8,
    noise: 6,
    min_size: 12,
    max_size: 180,
    max_zones: 6,
    ema_pos: 0.4,
    ema_size: 0.3,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function normalizeSettings(raw: Partial<DriveSettings> | null | undefined): DriveSettings {
  const src = raw ?? {};
  const expo = clamp(Number(src.expo ?? DEFAULT_SETTINGS.expo), -1, 1);
  return {
    expo,
    expo_x: clamp(Number(src.expo_x ?? src.expo ?? DEFAULT_SETTINGS.expo_x), -1, 1),
    expo_y: clamp(Number(src.expo_y ?? src.expo ?? DEFAULT_SETTINGS.expo_y), -1, 1),
    deadzone: clamp(Number(src.deadzone ?? DEFAULT_SETTINGS.deadzone), 0, 0.9),
    limit: clamp(Number(src.limit ?? DEFAULT_SETTINGS.limit), 0, 1),
    pan_speed: clampSpeed(Number(src.pan_speed ?? DEFAULT_SETTINGS.pan_speed)),
    osd: src.osd === undefined ? DEFAULT_SETTINGS.osd : Boolean(src.osd),
    scene: { ...DEFAULT_SETTINGS.scene, ...(src.scene ?? {}) },
    motion: { ...DEFAULT_SETTINGS.motion, ...(src.motion ?? {}) },
    poi: { ...DEFAULT_SETTINGS.poi, ...(src.poi ?? {}) },
  };
}

export function mixerFromSettings(s: DriveSettings): MixerConfig {
  return {
    expo: s.expo,
    expo_x: s.expo_x,
    expo_y: s.expo_y,
    deadzone: s.deadzone,
    limit: s.limit,
  };
}

export function settingsPath(): string {
  return process.env.FOX_SETTINGS_PATH ?? resolve(piPackageRoot(), 'settings.json');
}

export function loadSettings(path = settingsPath()): DriveSettings {
  if (!existsSync(path)) return { ...DEFAULT_SETTINGS, scene: { ...DEFAULT_SETTINGS.scene } };
  try {
    return normalizeSettings(JSON.parse(readFileSync(path, 'utf8')) as Partial<DriveSettings>);
  } catch {
    return normalizeSettings(null);
  }
}

export function saveSettings(next: DriveSettings, path = settingsPath()): DriveSettings {
  const clean = normalizeSettings(next);
  writeFileSync(path, `${JSON.stringify(clean, null, 2)}\n`, 'utf8');
  return clean;
}
