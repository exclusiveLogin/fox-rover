/**
 * Composition root: конфиг, лог, FSM, HTTP, UDP к S3.
 * Слайс 04: keepalive пока линк оператора up; обрыв → link_lost и стики 0.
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

const KEEPALIVE_MS = 250;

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
  let stopMode = 0;
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  const stopKeepalive = (): void => {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
  };

  const startKeepalive = (): void => {
    stopKeepalive();
    cmd.sendKeepalive();
    keepaliveTimer = setInterval(() => {
      cmd.sendKeepalive();
    }, KEEPALIVE_MS);
  };

  const server = createHttpServer({
    getHealth: () => getHealth(fsm),
    getTelem: () => link.telem,
    applyDrive: (body) => {
      if (!fsm.driveGateOpen()) {
        return { ok: false, error: 'drive_gate' };
      }
      stopMode = body.stop_mode;
      const moving = body.left !== 0 || body.right !== 0;
      if (moving) fsm.enterDrive();
      else if (fsm.getState() === 'drive') fsm.enterIdle();
      const ok = cmd.sendDrive(body.left, body.right, body.stop_mode, 1);
      return ok ? { ok: true } : { ok: false, error: 's3_unresolved' };
    },
    setLink: (up) => {
      if (up) {
        fsm.clearEstop();
        if (fsm.getState() === 'link_lost' || fsm.getState() === 'idle' || fsm.getState() === 'drive') {
          if (fsm.getState() === 'link_lost') fsm.enterIdle();
        }
        startKeepalive();
        log.info('operator link up');
      } else {
        stopKeepalive();
        cmd.sendDrive(0, 0, stopMode, 0);
        fsm.enterLinkLost();
        log.info('operator link down → link_lost');
      }
      return { ok: true, state: fsm.getState() };
    },
    estop: () => {
      stopKeepalive();
      const ok = cmd.sendEstop();
      fsm.enterEstop();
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
      stopKeepalive();
      cmd.close();
      await telem.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
