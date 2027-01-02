/**
 * Команды хода Pi: XY через микшер, jog, demo, stop.
 * Всё проход через FSM gate. Demo не обходит safety.
 */

import { mixXY, type MixerConfig, DEFAULT_MIXER } from '../../domain/drive/mixer.js';
import type { RoverFsm } from '../fsm/roverFsm.js';
import type { CmdSend } from '../../infrastructure/udp/cmdSend.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export type DriveOut = { left: number; right: number; stop_mode: number };

type DemoStep = { left: number; right: number; ms: number };

const DEMO_STEPS: DemoStep[] = [
  { left: 500, right: 0, ms: 250 },
  { left: 0, right: 500, ms: 250 },
  { left: 500, right: 500, ms: 250 },
  { left: -500, right: -500, ms: 250 },
  { left: -500, right: 500, ms: 250 },
  { left: 500, right: -500, ms: 250 },
  { left: 200, right: 200, ms: 150 },
  { left: 400, right: 400, ms: 150 },
  { left: 600, right: 600, ms: 150 },
  { left: 0, right: 0, ms: 200 },
];

export class DriveService {
  private stopMode = 0;
  private last: DriveOut = { left: 0, right: 0, stop_mode: 0 };
  private demoTimer: ReturnType<typeof setTimeout> | null = null;
  private demoIdx = 0;
  mixer: MixerConfig = { ...DEFAULT_MIXER };

  constructor(
    private readonly fsm: RoverFsm,
    private readonly cmd: CmdSend,
    private readonly log: Logger,
    private readonly onMotion: () => void,
  ) {}

  getLast(): DriveOut {
    return this.last;
  }

  getStopMode(): number {
    return this.stopMode;
  }

  setStopMode(mode: number): { ok: boolean; error?: string } {
    this.stopMode = mode ? 1 : 0;
    return this.applyRaw(0, 0);
  }

  driveXY(x: number, y: number): { ok: boolean; error?: string; out?: DriveOut } {
    const mixed = mixXY(x, y, this.mixer);
    const r = this.applyRaw(mixed.left, mixed.right);
    return r.ok ? { ok: true, out: this.last } : r;
  }

  driveRaw(left: number, right: number, stopMode?: number): { ok: boolean; error?: string } {
    if (stopMode !== undefined) this.stopMode = stopMode ? 1 : 0;
    return this.applyRaw(left, right);
  }

  stop(): { ok: boolean; error?: string } {
    this.stopDemo();
    return this.applyRaw(0, 0);
  }

  jog(side: 'left' | 'right', dir: number): { ok: boolean; error?: string; out?: DriveOut } {
    const v = dir >= 0 ? 400 : -400;
    const left = side === 'left' ? v : 0;
    const right = side === 'right' ? v : 0;
    const r = this.applyRaw(left, right);
    return r.ok ? { ok: true, out: this.last } : r;
  }

  startDemo(): { ok: boolean; error?: string } {
    if (!this.fsm.driveGateOpen()) return { ok: false, error: 'drive_gate' };
    this.stopDemo();
    this.demoIdx = 0;
    this.log.info('demo start');
    this.runDemoStep();
    return { ok: true };
  }

  stopDemo(): void {
    if (this.demoTimer) {
      clearTimeout(this.demoTimer);
      this.demoTimer = null;
    }
  }

  /** Estop рвёт demo и шлёт кадр ESTOP. */
  estop(): { ok: boolean; error?: string } {
    this.stopDemo();
    this.last = { left: 0, right: 0, stop_mode: 1 };
    this.fsm.enterEstop();
    const ok = this.cmd.sendEstop();
    this.log.info('estop');
    return ok ? { ok: true } : { ok: false, error: 's3_unresolved' };
  }

  private runDemoStep(): void {
    if (!this.fsm.driveGateOpen()) {
      this.stopDemo();
      this.applyRaw(0, 0);
      return;
    }
    if (this.demoIdx >= DEMO_STEPS.length) {
      this.log.info('demo done');
      this.applyRaw(0, 0);
      return;
    }
    const step = DEMO_STEPS[this.demoIdx++];
    this.applyRaw(step.left, step.right);
    this.demoTimer = setTimeout(() => this.runDemoStep(), step.ms);
  }

  private applyRaw(left: number, right: number): { ok: boolean; error?: string } {
    if (!this.fsm.driveGateOpen()) {
      return { ok: false, error: 'drive_gate' };
    }
    const moving = left !== 0 || right !== 0;
    if (moving) this.fsm.enterDrive();
    else if (this.fsm.getState() === 'drive') this.fsm.enterIdle();
    this.onMotion();
    const ok = this.cmd.sendDrive(left, right, this.stopMode, 1);
    this.last = { left, right, stop_mode: this.stopMode };
    this.log.info(`applied L=${left} R=${right} stop=${this.stopMode}`);
    return ok ? { ok: true } : { ok: false, error: 's3_unresolved' };
  }
}
