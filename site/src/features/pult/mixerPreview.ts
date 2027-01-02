/**
 * Превью микшера на клиенте только для индикатора сырой→expo.
 * Боевой ход считает Pi (ADR 0007).
 */

const DEADZONE = 0.08;
const EXPO = 0.35;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function deadzone(v: number): number {
  const x = clamp(v, -1, 1);
  const mag = Math.abs(x);
  if (mag <= DEADZONE) return 0;
  return Math.sign(x) * ((mag - DEADZONE) / (1 - DEADZONE));
}

function expo(v: number): number {
  const x = clamp(v, -1, 1);
  return (1 - EXPO) * x + EXPO * x * x * x;
}

/** Сырое и после deadzone+expo, оба в −1…+1. */
export function previewAxis(raw: number): { raw: number; expo: number } {
  return { raw: clamp(raw, -1, 1), expo: expo(deadzone(raw)) };
}
