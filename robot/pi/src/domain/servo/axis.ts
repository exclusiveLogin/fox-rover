/**
 * Одна ось сервы: угол, скорость хода, импульс 500…2500 мкс.
 */

export const PAN_DEG_MIN = 0;
export const PAN_DEG_MAX = 180;
export const PAN_SPEED_MIN = 30;
export const PAN_SPEED_MAX = 3000;
export const PAN_HOME_DEG = 90;
export const PAN_DEFAULT_SPEED = 400;
export const PCA_ADDR = 0x40;

export type AxisLimits = {
  channel: number;
  min_deg: number;
  max_deg: number;
  home_deg: number;
  invert: boolean;
};

export type AxisState = {
  deg: number;
  target: number;
  speed: number;
  moving: boolean;
};

export const DEFAULT_AXIS_X: AxisLimits = {
  channel: 0,
  min_deg: PAN_DEG_MIN,
  max_deg: PAN_DEG_MAX,
  home_deg: PAN_HOME_DEG,
  invert: false,
};

export const DEFAULT_AXIS_Y: AxisLimits = {
  ...DEFAULT_AXIS_X,
  channel: 1,
};

export function clampRange(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function clampDeg(deg: number, limits: AxisLimits = DEFAULT_AXIS_X): number {
  return clampRange(deg, limits.min_deg, limits.max_deg, limits.home_deg);
}

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return PAN_DEFAULT_SPEED;
  return Math.min(PAN_SPEED_MAX, Math.max(PAN_SPEED_MIN, Math.round(speed)));
}

/** Угол на вал: invert зеркалит диапазон. */
export function applyInvert(deg: number, limits: AxisLimits): number {
  if (!limits.invert) return deg;
  return limits.min_deg + limits.max_deg - deg;
}

/** Тики PCA9685 при 50 Гц: min° → 500 мкс, max° → 2500 мкс. */
export function degToTicks(deg: number, limits: AxisLimits = DEFAULT_AXIS_X): number {
  const span = Math.max(1, limits.max_deg - limits.min_deg);
  const clamped = clampDeg(deg, limits);
  const t = (applyInvert(clamped, limits) - limits.min_deg) / span;
  const us = 500 + t * 2000;
  return Math.round((us * 4096) / 20000);
}
