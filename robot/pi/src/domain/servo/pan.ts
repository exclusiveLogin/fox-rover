/**
 * Совместимость старых имён PAN. Канон оси — `axis.ts`.
 */

export {
  PCA_ADDR,
  PAN_DEFAULT_SPEED,
  PAN_DEG_MAX,
  PAN_DEG_MIN,
  PAN_HOME_DEG,
  PAN_SPEED_MAX,
  PAN_SPEED_MIN,
  clampDeg,
  clampSpeed,
  degToTicks,
} from './axis.js';

export const PCA_PAN_CHANNEL = 0;

export type PanState = {
  deg: number;
  x: number;
  y: number;
  target: number;
  target_x: number;
  target_y: number;
  speed: number;
  moving: boolean;
};
