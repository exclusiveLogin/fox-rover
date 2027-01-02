/**
 * Composition root: FSM, HTTP, WS, UDP, Drive, Vision(cam, pan).
 * Слайс 06: snapshot OSD и `/ws`; живой WS держит keepalive.
 */

import type { Server } from 'node:http';
import { DriveService } from '../application/drive/driveService.js';
import { RoverFsm } from '../application/fsm/roverFsm.js';
import { getHealth } from '../application/queries/getHealth.js';
import { getSnapshot } from '../application/queries/getSnapshot.js';
import { emptyS3Link, type S3LinkState } from '../application/telemetry/s3Link.js';
import { loadEnv, type PiConfig } from '../infrastructure/config/loadEnv.js';
import { loadVision } from '../infrastructure/config/loadVision.js';
import { resolveS3Host } from '../infrastructure/discovery/s3Lease.js';
import { createLogger, type Logger } from '../infrastructure/log/logger.js';
import { createCmdSend, type CmdSend } from '../infrastructure/udp/cmdSend.js';
import { createTelemListen, type TelemListen } from '../infrastructure/udp/telemListen.js';
import { createSessionStore } from '../application/auth/sessionStore.js';
import { mountVision } from '../application/vision/mountVision.js';
import type { Vision } from '../application/vision/vision.js';
import { openI2cBus } from '../infrastructure/i2c/openBus.js';
import { Pca9685 } from '../infrastructure/i2c/pca9685.js';
import type { I2cBus } from '../infrastructure/i2c/i2cBus.js';
import { FakeI2cBus } from '../infrastructure/i2c/fakeI2cBus.js';
import { createCamProxy } from '../infrastructure/cam/camProxy.js';
import { LidarHub } from '../infrastructure/lidar/lidarHub.js';
import {
  loadSettings,
  mixerFromSettings,
  saveSettings,
  type DriveSettings,
} from '../application/settings/settingsStore.js';
import { createHttpServer } from '../presentation/http/createHttpServer.js';
import { createWsHub, type WsHub } from '../presentation/ws/createWsHub.js';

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
  const startedAt = Date.now();
  const visionCfg = loadVision();
  const cmd: CmdSend = createCmdSend({ port: config.udpCmdPort, log });
  let cmdHost: string | null = null;
  /** Лизы AP у fox часто закрыты (каталог 700). TELEM всё равно даёт IP S3. */
  const bindS3Host = (ip: string | null): void => {
    if (!ip || ip === cmdHost) return;
    cmdHost = ip;
    link.s3Host = ip;
    cmd.setTarget(ip);
    log.info(`s3 cmd ${ip}`);
  };
  const telem: TelemListen = createTelemListen({
    port: config.udpTelemPort,
    link,
    log,
    onHost: bindS3Host,
  });
  let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  let wsTimer: ReturnType<typeof setInterval> | null = null;
  let hub: WsHub | null = null;
  let camTimer: ReturnType<typeof setInterval> | null = null;
  let camHost: string | null = null;
  const lidar = new LidarHub(config, log);

  const cam = createCamProxy({
    config,
    log,
    camHost: () => camHost,
  });

  const snapshot = () =>
    getSnapshot({
      state: fsm.getState(),
      link,
      drive: drive.getLast(),
      startedAt,
      pan: { ...vision.panState(), fake: vision.pan.fake },
      cam: vision.cam.status(),
      lidar: lidar.view(),
    });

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
  let settings: DriveSettings = loadSettings();
  drive.mixer = mixerFromSettings(settings);
  const sessions = createSessionStore();
  let i2c: I2cBus = new FakeI2cBus();
  let pca = new Pca9685(i2c, config.pcaAddr);
  let vision: Vision = mountVision({ pca, cam, cfg: visionCfg, log, fake: true });

  const setOperatorLink = (up: boolean): void => {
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
  };

  const applyPan = (body: { deg?: number; x?: number; y?: number; speed?: number }) => {
    const speed = body.speed ?? settings.pan_speed;
    const x = body.x ?? body.deg;
    const y = body.y;
    if (x !== undefined && y !== undefined) return { ok: true as const, pan: vision.goXY(x, y, speed) };
    if (x !== undefined) return { ok: true as const, pan: vision.goX(x, speed) };
    if (y !== undefined) return { ok: true as const, pan: vision.goY(y, speed) };
    return { ok: true as const, pan: vision.panState() };
  };

  const server = createHttpServer({
    getHealth: () => getHealth(fsm),
    getTelem: () => link.telem,
    getDrive: () => drive.getLast(),
    getSnapshot: snapshot,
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
      setOperatorLink(up);
      return { ok: true, state: fsm.getState() };
    },
    estop: () => {
      stopKeepalive();
      return drive.estop();
    },
    getPan: () => ({ ...vision.panState(), fake: vision.pan.fake }),
    setPan: (body) => applyPan(body),
    getSettings: () => settings,
    setSettings: (body) => {
      settings = saveSettings({ ...settings, ...body } as DriveSettings);
      drive.mixer = mixerFromSettings(settings);
      return { ok: true, settings };
    },
    setLidarLinear: (enabled) => ({ ok: true, linear: lidar.setLinearEnabled(enabled) }),
    getCamStream: () => vision.cam.stream,
    config,
    sessions,
    log,
  });

  return {
    config,
    log,
    fsm,
    link,
    server,
    start: async () => {
      i2c = await openI2cBus(config, log);
      pca = new Pca9685(i2c, config.pcaAddr);
      vision = mountVision({ pca, cam, cfg: visionCfg, log, fake: i2c.fake });
      try {
        await pca.init();
        await vision.pan.home();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        log.error(`pca init: ${msg} → fake`);
        await i2c.close();
        i2c = new FakeI2cBus();
        pca = new Pca9685(i2c, config.pcaAddr);
        vision = mountVision({ pca, cam, cfg: visionCfg, log, fake: true });
        await pca.init();
        await vision.pan.home();
      }

      lidar.start();
      await telem.start();
      const s3 = resolveS3Host({
        hostname: config.s3Hostname,
        cmdHost: config.s3CmdHost,
        leasesPath: process.env.FOX_DHCP_LEASES,
      });
      bindS3Host(s3);
      log.info(s3 ? `s3 host ${s3}` : `s3 host не найден (${config.s3Hostname})`);

      camHost = resolveS3Host({
        hostname: config.camHostname,
        cmdHost: config.camCmdHost,
        leasesPath: process.env.FOX_DHCP_LEASES,
      });
      log.info(camHost ? `cam host ${camHost}` : `cam host не найден (${config.camHostname})`);
      await vision.cam.stream.probe();
      camTimer = setInterval(() => {
        camHost = resolveS3Host({
          hostname: config.camHostname,
          cmdHost: config.camCmdHost,
          leasesPath: process.env.FOX_DHCP_LEASES,
        });
        void vision.cam.stream.probe();
      }, 2000);

      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.httpPort, config.httpHost, () => {
          server.off('error', reject);
          log.info(`http://${config.httpHost}:${config.httpPort}`);
          fsm.enterIdle();
          resolve();
        });
      });

      hub = createWsHub({
        server,
        log,
        snapshot,
        sessions,
        onClients: (n) => {
          if (n > 0) setOperatorLink(true);
          else setOperatorLink(false);
          void vision.cam.stream.notifyClient(n > 0);
        },
      });
      wsTimer = setInterval(() => {
        hub?.broadcast(snapshot());
      }, 50);
    },
    stop: async () => {
      drive.stopDemo();
      vision.pan.stop();
      lidar.stop();
      stopKeepalive();
      if (camTimer) clearInterval(camTimer);
      if (wsTimer) clearInterval(wsTimer);
      hub?.close();
      cmd.close();
      await i2c.close();
      await telem.stop();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
