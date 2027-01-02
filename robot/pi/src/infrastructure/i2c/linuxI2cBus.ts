/**
 * Живая I2C на Linux: `i2c-bus`, если модуль есть.
 * Нет пакета или нет `/dev/i2c-N` — вызывающий берёт фейк.
 */

import { existsSync } from 'node:fs';
import type { I2cBus } from './i2cBus.js';

type PromisifiedBus = {
  writeByte: (addr: number, reg: number, value: number) => Promise<void>;
  close: () => Promise<void>;
};

export async function openLinuxI2cBus(busNo: number): Promise<I2cBus | null> {
  if (process.platform !== 'linux') return null;
  if (!existsSync(`/dev/i2c-${busNo}`)) return null;
  try {
    const spec = 'i2c-bus';
    const mod = (await import(spec)) as {
      openPromisified: (n: number) => Promise<PromisifiedBus>;
    };
    const bus = await mod.openPromisified(busNo);
    return {
      fake: false,
      writeByte: (addr, reg, value) => bus.writeByte(addr, reg, value),
      close: () => bus.close(),
    };
  } catch {
    return null;
  }
}
