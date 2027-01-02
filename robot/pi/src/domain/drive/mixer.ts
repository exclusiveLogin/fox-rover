/**
 * Микшер XY → left/right. Канон: ADR 0007, docs/plan.md слайс 05.
 * Вход стика −1…+1. Выход −1000…+1000 после deadzone, expo и лимита.
 */

export type MixerConfig = {
  deadzone: number;
  expo: number;
  limit: number;
};

export const DEFAULT_MIXER: MixerConfig = {
  deadzone: 0.08,
  expo: 0.35,
  limit: 1,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Мёртвая зона: внутри порога — ноль, снаружи растягиваем остаток на весь ход. */
export function applyDeadzone(v: number, deadzone: number): number {
  const x = clamp(v, -1, 1);
  const dz = clamp(deadzone, 0, 0.9);
  const mag = Math.abs(x);
  if (mag <= dz) return 0;
  const scaled = (mag - dz) / (1 - dz);
  return Math.sign(x) * scaled;
}

/** Expo: смесь линейного и куба. expo=0 — линейно, 1 — только куб. */
export function applyExpo(v: number, expo: number): number {
  const e = clamp(expo, 0, 1);
  const x = clamp(v, -1, 1);
  return (1 - e) * x + e * x * x * x;
}

export function mixXY(x: number, y: number, cfg: MixerConfig = DEFAULT_MIXER): { left: number; right: number } {
  const sx = applyExpo(applyDeadzone(x, cfg.deadzone), cfg.expo);
  const sy = applyExpo(applyDeadzone(y, cfg.deadzone), cfg.expo);
  const lim = clamp(cfg.limit, 0, 1);
  let left = (sy + sx) * lim;
  let right = (sy - sx) * lim;
  const peak = Math.max(1, Math.abs(left), Math.abs(right));
  left /= peak;
  right /= peak;
  return {
    left: Math.round(left * 1000),
    right: Math.round(right * 1000),
  };
}
