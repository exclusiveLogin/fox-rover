/**
 * Состояния FSM первой волны.
 * Канон: docs/sdd/fsm-policy.md, ADR 0017.
 * Слайс 01 использует только boot → idle.
 */

export const FSM_STATES = ['boot', 'idle', 'drive', 'link_lost', 'estop', 'ota'] as const;

export type FsmState = (typeof FSM_STATES)[number];
