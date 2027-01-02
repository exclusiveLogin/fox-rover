/** Открыть I2C: фейк по флагу, иначе Linux i2c-bus / smbus, иначе фейк. */

import { existsSync } from 'node:fs';
import type { PiConfig } from '../config/loadEnv.js';
import type { Logger } from '../log/logger.js';
import { FakeI2cBus } from './fakeI2cBus.js';
import type { I2cBus } from './i2cBus.js';
import { openLinuxI2cBus } from './linuxI2cBus.js';
import { openSmbusBus } from './smbusBus.js';

function resolveBusNo(preferred: number): number | null {
  if (existsSync(`/dev/i2c-${preferred}`)) return preferred;
  for (const n of [1, 2, 0, 3]) {
    if (existsSync(`/dev/i2c-${n}`)) return n;
  }
  return null;
}

export async function openI2cBus(config: PiConfig, log: Logger): Promise<I2cBus> {
  if (config.i2cFake) {
    log.info('i2c fake: FOX_I2C_FAKE');
    return new FakeI2cBus();
  }
  const busNo = resolveBusNo(config.i2cBus);
  if (busNo === null) {
    log.info('i2c fake: шины нет');
    return new FakeI2cBus();
  }
  if (busNo !== config.i2cBus) log.info(`i2c bus ${config.i2cBus} нет, беру ${busNo}`);

  const live = await openLinuxI2cBus(busNo);
  if (live) {
    log.info(`i2c live bus=${busNo} i2c-bus`);
    return live;
  }
  const smbus = await openSmbusBus(busNo);
  if (smbus) {
    log.info(`i2c live bus=${busNo} smbus`);
    return smbus;
  }
  log.info('i2c fake: нет i2c-bus и smbus');
  return new FakeI2cBus();
}
