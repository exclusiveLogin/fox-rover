/**
 * PCA9685: 50 Гц для серв. Каналы осей задаёт vision.json.
 * Регистры: MODE1 0x00, PRESCALE 0xFE, LEDn 0x06+4n.
 */

import type { I2cBus } from './i2cBus.js';

const MODE1 = 0x00;
const PRESCALE = 0xfe;
const LED0_ON_L = 0x06;
const SLEEP = 0x10;
const AI = 0x20;
const RESTART = 0x80;

export class Pca9685 {
  constructor(
    private readonly bus: I2cBus,
    private readonly addr: number,
  ) {}

  async init(): Promise<void> {
    await this.bus.writeByte(this.addr, MODE1, AI);
    await this.setFreq50();
  }

  async setChannel(channel: number, ticks: number): Promise<void> {
    const off = Math.max(0, Math.min(4095, Math.round(ticks)));
    const base = LED0_ON_L + 4 * channel;
    await this.bus.writeByte(this.addr, base, 0);
    await this.bus.writeByte(this.addr, base + 1, 0);
    await this.bus.writeByte(this.addr, base + 2, off & 0xff);
    await this.bus.writeByte(this.addr, base + 3, off >> 8);
  }

  private async setFreq50(): Promise<void> {
    const prescale = Math.round(25_000_000 / (4096 * 50)) - 1;
    await this.bus.writeByte(this.addr, MODE1, SLEEP | AI);
    await this.bus.writeByte(this.addr, PRESCALE, prescale);
    await this.bus.writeByte(this.addr, MODE1, AI);
    await this.bus.writeByte(this.addr, MODE1, RESTART | AI);
  }
}
