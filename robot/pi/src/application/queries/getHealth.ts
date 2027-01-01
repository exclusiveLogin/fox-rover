/**
 * Query здоровья сервиса. Только чтение состояния FSM.
 */

import type { FsmState } from '../../domain/fsm/state.js';
import type { RoverFsm } from '../fsm/roverFsm.js';

export type HealthDto = {
  ok: true;
  service: 'fox-rover-pi';
  state: FsmState;
};

export function getHealth(fsm: RoverFsm): HealthDto {
  return {
    ok: true,
    service: 'fox-rover-pi',
    state: fsm.getState(),
  };
}
