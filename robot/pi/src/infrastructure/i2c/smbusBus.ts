/**
 * Запасной I2C через python3-smbus: на Pi часто нет i2c-tools и node i2c-bus.
 * Процесс держим живым, запись сериализуем.
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { I2cBus } from './i2cBus.js';

const PY = `
import smbus, sys
bus = smbus.SMBus(int(sys.argv[1]))
for line in sys.stdin:
    parts = line.split()
    if len(parts) != 4 or parts[0] != 'W':
        print('ERR', flush=True)
        continue
    try:
        bus.write_byte_data(int(parts[1]), int(parts[2]), int(parts[3]))
        print('OK', flush=True)
    except Exception:
        print('ERR', flush=True)
`;

export async function openSmbusBus(busNo: number): Promise<I2cBus | null> {
  if (process.platform !== 'linux') return null;
  if (!existsSync(`/dev/i2c-${busNo}`)) return null;

  const child: ChildProcessWithoutNullStreams = spawn('python3', ['-u', '-c', PY, String(busNo)], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const ready = await new Promise<boolean>((resolve) => {
    const t = setTimeout(() => resolve(false), 1500);
    child.once('error', () => {
      clearTimeout(t);
      resolve(false);
    });
    child.once('spawn', () => {
      clearTimeout(t);
      resolve(true);
    });
  });
  if (!ready) {
    child.kill();
    return null;
  }

  let chain = Promise.resolve();

  const writeByte = (addr: number, reg: number, value: number): Promise<void> => {
    const run = chain.then(
      () =>
        new Promise<void>((resolve, reject) => {
          const onData = (buf: Buffer) => {
            child.stdout.off('data', onData);
            const line = buf.toString('utf8').trim();
            if (line === 'OK') resolve();
            else reject(new Error(`smbus write ${line}`));
          };
          child.stdout.on('data', onData);
          child.stdin.write(`W ${addr} ${reg} ${value}\n`);
        }),
    );
    chain = run.catch(() => undefined);
    return run;
  };

  return {
    fake: false,
    writeByte,
    close: async () => {
      child.stdin.end();
      child.kill();
    },
  };
}
