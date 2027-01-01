import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RoverFsm } from '../src/application/fsm/roverFsm.js';
import { getHealth } from '../src/application/queries/getHealth.js';
import type { Logger } from '../src/infrastructure/log/logger.js';

function silentLog(): { log: Logger; lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    log: {
      info: (msg) => {
        lines.push(msg);
      },
      error: (msg) => {
        lines.push(msg);
      },
    },
  };
}

test('FSM: boot → idle и health читает idle', () => {
  const { log, lines } = silentLog();
  const fsm = new RoverFsm(log);
  assert.equal(fsm.getState(), 'boot');
  fsm.enterIdle();
  assert.equal(fsm.getState(), 'idle');
  assert.deepEqual(lines, ['boot→idle']);
  assert.equal(getHealth(fsm).state, 'idle');
});

test('FSM: link_lost закрывает drive gate, возврат в idle', () => {
  const { log } = silentLog();
  const fsm = new RoverFsm(log);
  fsm.enterIdle();
  fsm.enterDrive();
  fsm.enterLinkLost();
  assert.equal(fsm.getState(), 'link_lost');
  assert.equal(fsm.driveGateOpen(), false);
  fsm.enterIdle();
  assert.equal(fsm.driveGateOpen(), true);
});
