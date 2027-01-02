/**
 * Хаб лидаров: фейк, живой LDS01/TS01, либо offline.
 * Ошибка порта не роняет процесс.
 */

import type { LidarSnapshot, ScanPoint } from '../../domain/lidar/types.js';
import type { PiConfig } from '../config/loadEnv.js';
import type { Logger } from '../log/logger.js';
import { LdsAssembler, parseLdsPacket } from './ldsParser.js';
import { openSerial, type SerialHandle } from './openSerial.js';
import { parseTs01Chunk } from './ts01Parser.js';

export class LidarHub {
  private scan = new Map<number, number>();
  private rpm: number | null = null;
  private scanStamp: number | null = null;
  private scanHz: number | null = null;
  private lastTurn = 0;
  private online360 = false;
  private fake360 = false;
  private linearEnabled: boolean;
  private linearOnline = false;
  private linearFake = false;
  private linearMm: number | null = null;
  private linearStamp: number | null = null;
  private serial360: SerialHandle | null = null;
  private serialLin: SerialHandle | null = null;
  private fakeTimer: ReturnType<typeof setInterval> | null = null;
  private readonly asm = new LdsAssembler();

  constructor(
    private readonly config: PiConfig,
    private readonly log: Logger,
  ) {
    this.linearEnabled = config.lidarLinearDefault;
  }

  start(): void {
    try {
      if (this.config.lidarFake) {
        this.startFake();
        return;
      }
      this.open360();
      if (this.linearEnabled) this.openLinear();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.log.error(`lidar start: ${msg}`);
    }
  }

  stop(): void {
    if (this.fakeTimer) clearInterval(this.fakeTimer);
    this.fakeTimer = null;
    this.serial360?.close();
    this.serialLin?.close();
    this.serial360 = null;
    this.serialLin = null;
  }

  setLinearEnabled(on: boolean): LidarSnapshot['linear'] {
    this.linearEnabled = on;
    if (!on) {
      this.serialLin?.close();
      this.serialLin = null;
      this.linearOnline = this.linearFake;
      if (!this.linearFake) this.linearMm = null;
      return this.view().linear;
    }
    if (this.config.lidarFake) {
      this.linearFake = true;
      this.linearOnline = true;
      this.linearMm = 820;
      this.linearStamp = Date.now();
      return this.view().linear;
    }
    this.openLinear();
    return this.view().linear;
  }

  view(): LidarSnapshot {
    const points: ScanPoint[] = [];
    for (const [angle, range] of this.scan) {
      points.push({ angle_deg: angle, range_mm: range });
    }
    points.sort((a, b) => a.angle_deg - b.angle_deg);
    return {
      scan360: {
        online: this.online360,
        fake: this.fake360,
        rpm: this.rpm,
        hz: this.scanHz,
        stamp_ms: this.scanStamp,
        points,
      },
      linear: {
        online: this.linearOnline,
        fake: this.linearFake,
        enabled: this.linearEnabled,
        range_mm: this.linearEnabled ? this.linearMm : null,
        stamp_ms: this.linearStamp,
      },
    };
  }

  private startFake(): void {
    this.fake360 = true;
    this.online360 = true;
    this.linearFake = true;
    this.tickFake();
    this.fakeTimer = setInterval(() => this.tickFake(), 200);
    this.log.info('lidar fake');
  }

  private tickFake(): void {
    const t = Date.now() / 1000;
    this.scan.clear();
    for (let a = 0; a < 360; a += 2) {
      const wall = 1400 + 400 * Math.sin((a + t * 20) * (Math.PI / 180));
      this.scan.set(a, Math.round(wall));
    }
    this.rpm = 300;
    this.scanHz = 5;
    this.scanStamp = Date.now();
    if (this.linearEnabled) {
      this.linearOnline = true;
      this.linearMm = 800 + Math.round(40 * Math.sin(t));
      this.linearStamp = Date.now();
    }
  }

  private open360(): void {
    const path = this.config.lidar360Path;
    this.serial360 = openSerial(path, this.config.lidar360Baud, this.log);
    if (!this.serial360) {
      this.online360 = false;
      this.log.info('lidar 360 offline');
      return;
    }
    this.online360 = true;
    this.serial360.stream.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      for (const pkt of this.asm.push(buf)) this.onPacket(pkt);
    });
    this.serial360.stream.on('error', (err) => {
      this.log.error(`lidar 360: ${err.message}`);
      this.online360 = false;
    });
    this.log.info(`lidar 360 ${path}`);
  }

  private onPacket(pkt: Buffer): void {
    const parsed = parseLdsPacket(pkt, this.config.lidar360Reverse);
    if (!parsed) return;
    this.rpm = parsed.speed_rpm;
    this.scanStamp = Date.now();
    this.online360 = true;
    for (const r of parsed.readings) {
      if (r.distance === null) this.scan.delete(r.angle);
      else this.scan.set(r.angle, r.distance);
    }
    if (pkt[1] === 0xf9) {
      const now = Date.now();
      if (this.lastTurn) this.scanHz = Math.round(10000 / (now - this.lastTurn)) / 10;
      this.lastTurn = now;
    }
  }

  private openLinear(): void {
    if (this.serialLin) return;
    const path = this.config.lidarLinearPath;
    if (!path) {
      this.linearOnline = false;
      this.log.info('lidar linear: путь пуст');
      return;
    }
    this.serialLin = openSerial(path, this.config.lidarLinearBaud, this.log);
    if (!this.serialLin) {
      this.linearOnline = false;
      return;
    }
    this.linearOnline = true;
    this.serialLin.stream.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const mm = parseTs01Chunk(buf);
      if (mm !== null) {
        this.linearMm = mm;
        this.linearStamp = Date.now();
      }
    });
    this.serialLin.stream.on('error', (err) => {
      this.log.error(`lidar linear: ${err.message}`);
      this.linearOnline = false;
    });
    this.log.info(`lidar linear ${path}`);
  }
}
