/**
 * Сырой serial без native-модуля: Linux open + stty.
 * Нет порта / нет прав — null, вызывающий живёт дальше.
 */

import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, openSync } from 'node:fs';
import type { Logger } from '../log/logger.js';

export type SerialHandle = {
  path: string;
  stream: ReturnType<typeof createReadStream>;
  close: () => void;
};

export function openSerial(path: string, baud: number, log: Logger): SerialHandle | null {
  if (!path || process.platform !== 'linux') return null;
  if (!existsSync(path)) {
    log.info(`lidar: нет ${path}`);
    return null;
  }
  try {
    const stty = spawnSync('stty', ['-F', path, String(baud), 'raw', '-echo', '-hupcl'], {
      encoding: 'utf8',
    });
    if (stty.status !== 0) {
      log.error(`lidar stty ${path}: ${stty.stderr || stty.status}`);
      return null;
    }
    const fd = openSync(path, 'r');
    const stream = createReadStream(path, { fd, autoClose: true });
    return {
      path,
      stream,
      close: () => {
        stream.destroy();
      },
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error(`lidar open ${path}: ${msg}`);
    return null;
  }
}
