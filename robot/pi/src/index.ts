/**
 * Точка входа сервиса Raspberry Pi.
 * Слайс 05: микшер, команды хода, keepalive.
 */

import { createApp } from './app/createApp.js';

const app = createApp();

app.log.info('pi service boot');

app.start().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  app.log.error(`start failed: ${msg}`);
  process.exitCode = 1;
});

async function shutdown(): Promise<void> {
  try {
    await app.stop();
  } finally {
    process.exit();
  }
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
