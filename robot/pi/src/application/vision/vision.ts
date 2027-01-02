/**
 * Зрение: камера + подвес. Сборка — `new Vision(cam, pan)`.
 */

import type { PanState } from '../../domain/servo/pan.js';
import type { PanRig } from '../pan/panRig.js';
import type { CamEye } from './camEye.js';

export class Vision {
  constructor(
    readonly cam: CamEye,
    readonly pan: PanRig,
  ) {}

  goX(deg: number, speed?: number): PanState {
    return this.pan.goX(deg, speed);
  }

  goY(deg: number, speed?: number): PanState {
    return this.pan.goY(deg, speed);
  }

  goXY(x: number, y: number, speed?: number): PanState {
    return this.pan.goXY(x, y, speed);
  }

  panState(): PanState {
    return this.pan.getState();
  }
}
