/**
 * FSM сервиса Pi.
 * Слайс 04: boot→idle, link_lost при обрыве линка, estop.
 * Канон: docs/sdd/fsm-policy.md, ADR 0015/0017.
 */

import type { FsmState } from '../../domain/fsm/state.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export class RoverFsm {
  private state: FsmState = 'boot';

  constructor(private readonly log: Logger) {}

  getState(): FsmState {
    return this.state;
  }

  /** Ход разрешён только в idle/drive. */
  driveGateOpen(): boolean {
    return this.state === 'idle' || this.state === 'drive';
  }

  enterIdle(): void {
    if (this.state === 'idle') return;
    if (this.state !== 'boot' && this.state !== 'link_lost' && this.state !== 'drive') {
      throw new Error(`FSM: idle нельзя из ${this.state}`);
    }
    this.go('idle');
  }

  enterDrive(): void {
    if (!this.driveGateOpen()) {
      throw new Error(`FSM: drive gate закрыт (${this.state})`);
    }
    if (this.state !== 'drive') this.go('drive');
  }

  enterLinkLost(): void {
    if (this.state === 'boot' || this.state === 'idle' || this.state === 'drive') {
      this.go('link_lost');
    }
  }

  enterEstop(): void {
    if (this.state !== 'estop') this.go('estop');
  }

  clearEstop(): void {
    if (this.state === 'estop') this.go('idle');
  }

  private go(next: FsmState): void {
    const from = this.state;
    this.state = next;
    this.log.info(`${from}→${next}`);
  }
}
