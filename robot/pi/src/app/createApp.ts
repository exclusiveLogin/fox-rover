/**
 * Composition root: собирает конфиг, лог, FSM и HTTP.
 * Транспорт UDP/WS/I2C сюда ещё не входит.
 */

import type { Server } from 'node:http';
import { RoverFsm } from '../application/fsm/roverFsm.js';
import { getHealth } from '../application/queries/getHealth.js';
import { loadEnv, type PiConfig } from '../infrastructure/config/loadEnv.js';
import { createLogger, type Logger } from '../infrastructure/log/logger.js';
import { createHttpServer } from '../presentation/http/createHttpServer.js';

export type App = {
  config: PiConfig;
  log: Logger;
  fsm: RoverFsm;
  server: Server;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

export function createApp(config: PiConfig = loadEnv()): App {
  const log = createLogger();
  const fsm = new RoverFsm(log);
  const server = createHttpServer({
    getHealth: () => getHealth(fsm),
    log,
  });

  return {
    config,
    log,
    fsm,
    server,
    start: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.httpPort, config.httpHost, () => {
          server.off('error', reject);
          log.info(`http://${config.httpHost}:${config.httpPort}`);
          fsm.enterIdle();
          resolve();
        });
      }),
    stop: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
