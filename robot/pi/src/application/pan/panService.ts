/**
 * PAN: интерполяция угла за `speed` мс, канал 0 PCA9685.
 */

import {
  clampDeg,
  clampSpeed,
  degToTicks,
  PAN_DEFAULT_SPEED,
  PAN_HOME_DEG,
  PCA_PAN_CHANNEL,
  type PanState,
} from '../../domain/servo/pan.js';
import type { Pca9685 } from '../../infrastructure/i2c/pca9685.js';
import type { Logger } from '../../infrastructure/log/logger.js';

const STEP_MS = 20;

export class PanService {
  private deg = PAN_HOME_DEG;
  private target = PAN_HOME_DEG;
  private speed = PAN_DEFAULT_SPEED;
  private from = PAN_HOME_DEG;
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly pca: Pca9685,
    private readonly log: Logger,
    readonly fake: boolean,
  ) {}

  getState(): PanState {
    return {
      deg: Math.round(this.deg * 10) / 10,
      target: this.target,
      speed: this.speed,
      moving: this.timer !== null,
    };
  }

  async home(): Promise<void> {
    this.deg = PAN_HOME_DEG;
    this.target = PAN_HOME_DEG;
    await this.pca.setChannel(PCA_PAN_CHANNEL, degToTicks(this.deg));
  }

  setPan(deg: number, speed?: number): PanState {
    this.target = clampDeg(deg);
    if (speed !== undefined) this.speed = clampSpeed(speed);
    this.from = this.deg;
    this.startedAt = Date.now();
    this.log.info(`pan → ${this.target}° speed=${this.speed} fake=${this.fake}`);
    if (Math.abs(this.target - this.deg) < 0.05) {
      this.stopTimer();
      return this.getState();
    }
    if (!this.timer) {
      this.timer = setInterval(() => {
        void this.tick();
      }, STEP_MS);
    }
    return this.getState();
  }

  stop(): void {
    this.stopTimer();
  }

  private async tick(): Promise<void> {
    const t = Math.min(1, (Date.now() - this.startedAt) / this.speed);
    this.deg = this.from + (this.target - this.from) * t;
    try {
      await this.pca.setChannel(PCA_PAN_CHANNEL, degToTicks(this.deg));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.log.error(`pan i2c: ${msg}`);
    }
    if (t >= 1) {
      this.deg = this.target;
      this.stopTimer();
    }
  }

  private stopTimer(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
