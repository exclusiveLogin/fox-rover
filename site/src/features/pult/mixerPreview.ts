/**
 * Превью микшера на клиенте: график, стик, диапазоны.
 * Боевой ход считает Pi (ADR 0007). Формулы те же, что в mixer.ts.
 */

export type MixerPreviewCfg = {
  deadzone: number;
  expo_x: number;
  expo_y: number;
  limit: number;
};

export const DEFAULT_PREVIEW: MixerPreviewCfg = {
  deadzone: 0.08,
  expo_x: 0.35,
  expo_y: 0.35,
  limit: 1,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function applyDeadzone(v: number, deadzone: number): number {
  const x = clamp(v, -1, 1);
  const dz = clamp(deadzone, 0, 0.9);
  const mag = Math.abs(x);
  if (mag <= dz) return 0;
  return Math.sign(x) * ((mag - dz) / (1 - dz));
}

export function applyExpo(v: number, expo: number): number {
  const e = clamp(expo, -1, 1);
  const x = clamp(v, -1, 1);
  if (e === 0) return x;
  const a = Math.abs(e);
  if (e > 0) return (1 - a) * x + a * x * x * x;
  const sign = x >= 0 ? 1 : -1;
  return (1 - a) * x + a * sign * Math.pow(Math.abs(x), 1 / 3);
}

export type AxisPreview = {
  raw: number;
  gated: number;
  expo: number;
};

/** Сырое, после deadzone и после expo. */
export function previewAxis(raw: number, expo: number, deadzone: number): AxisPreview {
  const gated = applyDeadzone(raw, deadzone);
  return { raw: clamp(raw, -1, 1), gated, expo: applyExpo(gated, expo) };
}

export function previewMix(
  x: number,
  y: number,
  cfg: MixerPreviewCfg,
): { x: AxisPreview; y: AxisPreview; left: number; right: number } {
  const ax = previewAxis(x, cfg.expo_x, cfg.deadzone);
  const ay = previewAxis(y, cfg.expo_y, cfg.deadzone);
  const lim = clamp(cfg.limit, 0, 1);
  let left = (ay.expo + ax.expo) * lim;
  let right = (ay.expo - ax.expo) * lim;
  const peak = Math.max(1, Math.abs(left), Math.abs(right));
  left /= peak;
  right /= peak;
  return {
    x: ax,
    y: ay,
    left: Math.round(left * 1000),
    right: Math.round(right * 1000),
  };
}
