/**
 * Одна ось подвеса: интерполяция угла за `speed` мс, свой канал PCA9685.
 */

import {
  clampDeg,
  clampSpeed,
  degToTicks,
  PAN_DEFAULT_SPEED,
  type AxisLimits,
  type AxisState,
} from '../../domain/servo/axis.js';
import type { Pca9685 } from '../../infrastructure/i2c/pca9685.js';
import type { Logger } from '../../infrastructure/log/logger.js';

const STEP_MS = 20;

export class AxisService {
  private deg: number;
  private target: number;
  private speed = PAN_DEFAULT_SPEED;
  private from: number;
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly pca: Pca9685,
    readonly limits: AxisLimits,
    private readonly log: Logger,
    private readonly name: string,
  ) {
    this.deg = limits.home_deg;
    this.target = limits.home_deg;
    this.from = limits.home_deg;
  }

  getState(): AxisState {
    return {
      deg: Math.round(this.deg * 10) / 10,
      target: this.target,
      speed: this.speed,
      moving: this.timer !== null,
    };
  }

  async home(): Promise<void> {
    this.deg = this.limits.home_deg;
    this.target = this.limits.home_deg;
    await this.pca.setChannel(this.limits.channel, degToTicks(this.deg, this.limits));
  }

  go(deg: number, speed?: number): AxisState {
    this.target = clampDeg(deg, this.limits);
    if (speed !== undefined) this.speed = clampSpeed(speed);
    this.from = this.deg;
    this.startedAt = Date.now();
    this.log.info(`${this.name} → ${this.target}° ch=${this.limits.channel} speed=${this.speed}`);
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
      await this.pca.setChannel(this.limits.channel, degToTicks(this.deg, this.limits));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.log.error(`${this.name} i2c: ${msg}`);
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
