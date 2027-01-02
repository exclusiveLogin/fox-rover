/**
 * PAN: угол 0…180°, скорость хода 30…3000 мс, импульс сервы 500…2500 мкс.
 */

export const PAN_DEG_MIN = 0;
export const PAN_DEG_MAX = 180;
export const PAN_SPEED_MIN = 30;
export const PAN_SPEED_MAX = 3000;
export const PAN_HOME_DEG = 90;
export const PAN_DEFAULT_SPEED = 400;
export const PCA_PAN_CHANNEL = 0;
export const PCA_ADDR = 0x40;

export type PanState = {
  deg: number;
  target: number;
  speed: number;
  moving: boolean;
};

export function clampDeg(deg: number): number {
  if (!Number.isFinite(deg)) return PAN_HOME_DEG;
  return Math.min(PAN_DEG_MAX, Math.max(PAN_DEG_MIN, deg));
}

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return PAN_DEFAULT_SPEED;
  return Math.min(PAN_SPEED_MAX, Math.max(PAN_SPEED_MIN, Math.round(speed)));
}

/** Тики PCA9685 при 50 Гц: 0° → 500 мкс, 180° → 2500 мкс. */
export function degToTicks(deg: number): number {
  const us = 500 + (clampDeg(deg) / 180) * 2000;
  return Math.round((us * 4096) / 20000);
}
