/** Карта вводов клиента. Канон: docs/sdd/input-map.md. */

export type ActionId =
  | 'drive_xy'
  | 'pan'
  | 'stop'
  | 'estop'
  | 'stop_mode'
  | 'cam_led'
  | 'cam_photo'
  | 'cv_scene'
  | 'cv_motion'
  | 'cv_poi'
  | 'stream'
  | 'demo'
  | 'webcam';

export type PadBind = { kind: 'axis' | 'button' | 'hat'; index: number };

export type ActionBind = {
  ui: boolean;
  hide_ui: boolean;
  pad?: PadBind;
  key?: string;
};

export type InputMap = Record<ActionId, ActionBind>;

export const ACTION_LABEL: Record<ActionId, string> = {
  drive_xy: 'ход XY',
  pan: 'PAN',
  stop: 'STOP',
  estop: 'Estop',
  stop_mode: 'выбег / ручник',
  cam_led: 'LED CAM',
  cam_photo: 'фото',
  cv_scene: 'CV Scene',
  cv_motion: 'CV Motion',
  cv_poi: 'CV POI',
  stream: 'стрим',
  demo: 'Demo',
  webcam: 'вебка',
};

export const ACTION_IDS = Object.keys(ACTION_LABEL) as ActionId[];

export const DEFAULT_MAP: InputMap = {
  drive_xy: { ui: true, hide_ui: false, pad: { kind: 'axis', index: 1 }, key: 'KeyW' },
  pan: { ui: true, hide_ui: false, pad: { kind: 'axis', index: 0 } },
  stop: { ui: true, hide_ui: false, pad: { kind: 'button', index: 0 }, key: 'Space' },
  estop: { ui: true, hide_ui: false, pad: { kind: 'button', index: 1 }, key: 'KeyE' },
  stop_mode: { ui: true, hide_ui: false },
  cam_led: { ui: true, hide_ui: false, pad: { kind: 'button', index: 2 } },
  cam_photo: { ui: true, hide_ui: false, pad: { kind: 'button', index: 3 } },
  cv_scene: { ui: true, hide_ui: false },
  cv_motion: { ui: true, hide_ui: false },
  cv_poi: { ui: true, hide_ui: false },
  stream: { ui: true, hide_ui: false },
  demo: { ui: true, hide_ui: false },
  webcam: { ui: true, hide_ui: false },
};

const KEY = 'fox-input-map';

export function loadMap(): InputMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_MAP };
    const parsed = JSON.parse(raw) as Partial<InputMap>;
    const next = { ...DEFAULT_MAP };
    for (const id of ACTION_IDS) {
      next[id] = { ...DEFAULT_MAP[id], ...(parsed[id] ?? {}) };
    }
    return next;
  } catch {
    return { ...DEFAULT_MAP };
  }
}

export function saveMap(map: InputMap): void {
  localStorage.setItem(KEY, JSON.stringify(map));
}

export function uiVisible(map: InputMap, id: ActionId): boolean {
  return map[id].ui && !map[id].hide_ui;
}
