/**
 * Двухосевой подвес: X и Y — две сервы. Команды goX / goY / goXY.
 */

import type { PanBind } from '../../infrastructure/config/loadVision.js';
import type { PanState } from '../../domain/servo/pan.js';
import type { Pca9685 } from '../../infrastructure/i2c/pca9685.js';
import type { Logger } from '../../infrastructure/log/logger.js';
import { AxisService } from '../servo/axisService.js';

export class PanRig {
  readonly x: AxisService;
  readonly y: AxisService;

  constructor(
    pca: Pca9685,
    bind: PanBind,
    log: Logger,
    readonly fake: boolean,
  ) {
    this.x = new AxisService(pca, bind.x, log, 'pan.x');
    this.y = new AxisService(pca, bind.y, log, 'pan.y');
  }

  getState(): PanState {
    const x = this.x.getState();
    const y = this.y.getState();
    return {
      deg: x.deg,
      x: x.deg,
      y: y.deg,
      target: x.target,
      target_x: x.target,
      target_y: y.target,
      speed: x.speed,
      moving: x.moving || y.moving,
    };
  }

  async home(): Promise<void> {
    await this.x.home();
    await this.y.home();
  }

  goX(deg: number, speed?: number): PanState {
    this.x.go(deg, speed);
    return this.getState();
  }

  goY(deg: number, speed?: number): PanState {
    this.y.go(deg, speed);
    return this.getState();
  }

  goXY(x: number, y: number, speed?: number): PanState {
    this.x.go(x, speed);
    this.y.go(y, speed);
    return this.getState();
  }

  stop(): void {
    this.x.stop();
    this.y.stop();
  }
}
