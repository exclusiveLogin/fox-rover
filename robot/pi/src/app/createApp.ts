/**
 * Composition root: FSM, HTTP, UDP, Drive.
 * Слайс 05: XY через микшер, jog/demo/stop; keepalive на время хода.
 */

import type { Server } from 'node:http';
import { DriveService } from '../application/drive/driveService.js';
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
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  const stopKeepalive = (): void => {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
  };

  const startKeepalive = (): void => {
    if (keepaliveTimer) return;
    cmd.sendKeepalive();
    keepaliveTimer = setInterval(() => {
      cmd.sendKeepalive();
    }, KEEPALIVE_MS);
  };

  const drive = new DriveService(fsm, cmd, log, startKeepalive);

  const server = createHttpServer({
    getHealth: () => getHealth(fsm),
    getTelem: () => link.telem,
    getDrive: () => drive.getLast(),
    applyDrive: (body) => drive.driveRaw(body.left, body.right, body.stop_mode),
    driveXY: (x, y) => drive.driveXY(x, y),
    stop: () => drive.stop(),
    setStopMode: (mode) => drive.setStopMode(mode),
    jog: (side, dir) => drive.jog(side, dir),
    demoStart: () => drive.startDemo(),
    demoStop: () => {
      drive.stopDemo();
      return drive.stop();
    },
    setLink: (up) => {
      if (up) {
        fsm.clearEstop();
        if (fsm.getState() === 'link_lost') fsm.enterIdle();
        startKeepalive();
        log.info('operator link up');
      } else {
        drive.stopDemo();
        stopKeepalive();
        cmd.sendDrive(0, 0, drive.getStopMode(), 0);
        fsm.enterLinkLost();
        log.info('operator link down → link_lost');
      }
      return { ok: true, state: fsm.getState() };
    },
    estop: () => {
      stopKeepalive();
      return drive.estop();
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
      drive.stopDemo();
      stopKeepalive();
      cmd.close();
      await telem.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
