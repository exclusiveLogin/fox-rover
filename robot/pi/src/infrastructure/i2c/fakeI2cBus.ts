/**
 * Фейк шины: пишет в RAM, DoD и хост без PCA живут дальше.
 */

import type { I2cBus } from './i2cBus.js';

export type FakeWrite = { addr: number; reg: number; value: number };

export class FakeI2cBus implements I2cBus {
  readonly fake = true;
  readonly writes: FakeWrite[] = [];
  private readonly mem = new Map<string, number>();

  async writeByte(addr: number, reg: number, value: number): Promise<void> {
    this.writes.push({ addr, reg, value });
    this.mem.set(`${addr}:${reg}`, value);
  }

  readMem(addr: number, reg: number): number | undefined {
    return this.mem.get(`${addr}:${reg}`);
  }

  async close(): Promise<void> {
    /* RAM */
  }
}
