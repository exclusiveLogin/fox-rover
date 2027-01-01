/**
 * Stub FSM сервиса Pi.
 * Старт: boot. После подъёма HTTP — idle.
 * Политики хода, link guard и estop появятся в следующих слайсах.
 */

import type { FsmState } from '../../domain/fsm/state.js';
import type { Logger } from '../../infrastructure/log/logger.js';

export class RoverFsm {
  private state: FsmState = 'boot';

  constructor(private readonly log: Logger) {}

  getState(): FsmState {
    return this.state;
  }

  /** Переход boot → idle. Повторный вызов в idle ничего не меняет. */
  enterIdle(): void {
    if (this.state === 'idle') return;
    if (this.state !== 'boot') {
      throw new Error(`FSM stub: idle только из boot, сейчас ${this.state}`);
    }
    const from = this.state;
    this.state = 'idle';
    this.log.info(`${from}→idle`);
  }
}
