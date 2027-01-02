/**
 * Composition root: конфиг, лог, FSM, HTTP, UDP к S3.
 * Слайс 03: сырой POST /drive → DRIVE left/right.
 */

import type { Server } from 'node:http';
import { RoverFsm } from '../application/fsm/roverFsm.js';
import { getHealth } from '../application/queries/getHealth.js';
import { emptyS3Link, type S3LinkState } from '../application/telemetry/s3Link.js';
import { loadEnv, type PiConfig } from '../infrastructure/config/loadEnv.js';
import { resolveS3Host } from '../infrastructure/discovery/s3Lease.js';
import { createLogger, type Logger } from '../infrastructure/log/logger.js';
import { createCmdSend, type CmdSend } from '../infrastructure/udp/cmdSend.js';
import { createTelemListen, type TelemListen } from '../infrastructure/udp/telemListen.js';
import { createHttpServer } from '../presentation/http/createHttpServer.js';

export type App = {
  config: PiConfig;
  log: Logger;
  fsm: RoverFsm;
  link: S3LinkState;
  server: Server;
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

export function createApp(config: PiConfig = loadEnv()): App {
  const log = createLogger();
  const fsm = new RoverFsm(log);
  const link = emptyS3Link();
  const telem: TelemListen = createTelemListen({
    port: config.udpTelemPort,
    link,
    log,
  });
  const cmd: CmdSend = createCmdSend({ port: config.udpCmdPort, log });
  const server = createHttpServer({
    getHealth: () => getHealth(fsm),
    getTelem: () => link.telem,
    applyDrive: (body) => {
      const ok = cmd.sendDrive(body.left, body.right, body.stop_mode, 1);
      return ok ? { ok: true } : { ok: false, error: 's3_unresolved' };
    },
    log,
  });

  return {
    config,
    log,
    fsm,
    link,
    server,
    start: async () => {
      await telem.start();
      const s3 = resolveS3Host({
        hostname: config.s3Hostname,
        cmdHost: config.s3CmdHost,
        leasesPath: process.env.FOX_DHCP_LEASES,
      });
      link.s3Host = s3;
      cmd.setTarget(s3);
      log.info(s3 ? `s3 host ${s3}` : `s3 host не найден (${config.s3Hostname})`);

      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.httpPort, config.httpHost, () => {
          server.off('error', reject);
          log.info(`http://${config.httpHost}:${config.httpPort}`);
          fsm.enterIdle();
          resolve();
        });
      });
    },
    stop: async () => {
      cmd.close();
      await telem.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
