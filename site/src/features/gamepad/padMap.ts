/** Карта стандартного Gamepad → ход. Мёртвая зона на клиенте, expo на Pi. */

export type PadDrive = { x: number; y: number };

export function applyDeadzone(v: number, dz = 0.08): number {
  if (!Number.isFinite(v)) return 0;
  return Math.abs(v) < dz ? 0 : Math.max(-1, Math.min(1, v));
}

/** Standard mapping: ось 1 газ (инверт), ось 0/2 руль. */
export function padToDrive(axes: readonly number[], mode: 'dual' | 'single'): PadDrive {
  const steer = applyDeadzone(mode === 'single' ? (axes[0] ?? 0) : (axes[2] ?? axes[0] ?? 0));
  const throttle = applyDeadzone(-(axes[1] ?? 0));
  return { x: steer, y: throttle };
}

export function buttonPressed(buttons: readonly { pressed: boolean }[], index: number): boolean {
  return Boolean(buttons[index]?.pressed);
}
