/** Карта Gamepad → ход. Мёртвая зона клиента; expo считает Pi. */

import { axisFromPad, type InputMap } from '../input/inputMap';

export type PadDrive = { x: number; y: number };

export function applyDeadzone(v: number, dz = 0.08): number {
  if (!Number.isFinite(v)) return 0;
  return Math.abs(v) < dz ? 0 : Math.max(-1, Math.min(1, v));
}

/** Standard mapping, если в карте нет своей оси. */
export function padToDrive(axes: readonly number[], mode: 'dual' | 'single'): PadDrive {
  const steer = applyDeadzone(mode === 'single' ? (axes[0] ?? 0) : (axes[2] ?? axes[0] ?? 0));
  const throttle = applyDeadzone(-(axes[1] ?? 0));
  return { x: steer, y: throttle };
}

/** Ход по карте назначений: оси пада, иначе standard mapping. */
export function padToDriveMapped(
  axes: readonly number[],
  mode: 'dual' | 'single',
  map: InputMap,
): PadDrive {
  const mappedX = axisFromPad(axes, map.drive_x.pad);
  const mappedY = axisFromPad(axes, map.drive_y.pad);
  if (mappedX === null && mappedY === null) return padToDrive(axes, mode);
  const fallback = padToDrive(axes, mode);
  return {
    x: applyDeadzone(mappedX ?? fallback.x),
    y: applyDeadzone(mappedY ?? fallback.y),
  };
}

export function buttonPressed(buttons: readonly { pressed: boolean }[], index: number): boolean {
  return Boolean(buttons[index]?.pressed);
}
