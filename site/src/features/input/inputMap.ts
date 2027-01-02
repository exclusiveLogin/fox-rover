/** Карта вводов клиента. Канон: docs/sdd/input-map.md. */

export type ActionId =
  | 'drive_y'
  | 'drive_x'
  | 'pan_x'
  | 'pan_y'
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

export type PadBind = { kind: 'axis' | 'button' | 'hat'; index: number; invert?: boolean };

export type KeyPair = { pos: string[]; neg: string[] };

export type ActionBind = {
  ui: boolean;
  hide_ui: boolean;
  pad?: PadBind;
  key?: string;
  keys?: KeyPair;
};

export type InputMap = Record<ActionId, ActionBind>;

export const ACTION_LABEL: Record<ActionId, string> = {
  drive_y: 'газ Y',
  drive_x: 'руль X',
  pan_x: 'подвес X',
  pan_y: 'подвес Y',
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

export const AXIS_IDS: ActionId[] = ['drive_y', 'drive_x', 'pan_x', 'pan_y'];
export const ACTION_IDS = Object.keys(ACTION_LABEL) as ActionId[];

export const DEFAULT_MAP: InputMap = {
  drive_y: {
    ui: true,
    hide_ui: false,
    pad: { kind: 'axis', index: 1, invert: true },
    keys: { pos: ['KeyW', 'ArrowUp'], neg: ['KeyS', 'ArrowDown'] },
  },
  drive_x: {
    ui: true,
    hide_ui: false,
    pad: { kind: 'axis', index: 2 },
    keys: { pos: ['KeyD', 'ArrowRight'], neg: ['KeyA', 'ArrowLeft'] },
  },
  pan_x: {
    ui: true,
    hide_ui: false,
    pad: { kind: 'axis', index: 0 },
    keys: { pos: ['KeyL'], neg: ['KeyJ'] },
  },
  pan_y: {
    ui: true,
    hide_ui: false,
    pad: { kind: 'axis', index: 3, invert: true },
    keys: { pos: ['KeyI'], neg: ['KeyK'] },
  },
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

function asKeys(raw: unknown, fallback?: KeyPair): KeyPair | undefined {
  if (!raw || typeof raw !== 'object') return fallback;
  const src = raw as { pos?: unknown; neg?: unknown };
  const pos = Array.isArray(src.pos) ? src.pos.filter((k) => typeof k === 'string') : fallback?.pos;
  const neg = Array.isArray(src.neg) ? src.neg.filter((k) => typeof k === 'string') : fallback?.neg;
  if (!pos || !neg) return fallback;
  return { pos, neg };
}

function migrate(parsed: Record<string, unknown>): Partial<InputMap> {
  const next: Partial<InputMap> = {};
  const old = parsed.drive_xy as ActionBind | undefined;
  if (old && !parsed.drive_y) {
    next.drive_y = {
      ...DEFAULT_MAP.drive_y,
      ui: old.ui,
      hide_ui: old.hide_ui,
    };
    next.drive_x = {
      ...DEFAULT_MAP.drive_x,
      ui: old.ui,
      hide_ui: old.hide_ui,
    };
  }
  const oldPan = parsed.pan as ActionBind | undefined;
  if (oldPan && !parsed.pan_x) {
    next.pan_x = {
      ...DEFAULT_MAP.pan_x,
      ui: oldPan.ui,
      hide_ui: oldPan.hide_ui,
      pad: oldPan.pad ?? DEFAULT_MAP.pan_x.pad,
    };
    next.pan_y = {
      ...DEFAULT_MAP.pan_y,
      ui: oldPan.ui,
      hide_ui: oldPan.hide_ui,
    };
  }
  return next;
}

export function loadMap(): InputMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_MAP);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const migrated = migrate(parsed);
    const next = structuredClone(DEFAULT_MAP);
    for (const id of ACTION_IDS) {
      const src = (migrated[id] ?? parsed[id] ?? {}) as Partial<ActionBind>;
      next[id] = {
        ...DEFAULT_MAP[id],
        ...src,
        keys: asKeys(src.keys, DEFAULT_MAP[id].keys),
      };
    }
    return next;
  } catch {
    return structuredClone(DEFAULT_MAP);
  }
}

export function saveMap(map: InputMap): void {
  localStorage.setItem(KEY, JSON.stringify(map));
}

export function uiVisible(map: InputMap, id: ActionId): boolean {
  return map[id].ui && !map[id].hide_ui;
}

export function resetBind(id: ActionId): ActionBind {
  return structuredClone(DEFAULT_MAP[id]);
}

export function formatPad(pad?: PadBind): string {
  if (!pad) return '—';
  const inv = pad.invert ? ' inv' : '';
  return `${pad.kind}:${pad.index}${inv}`;
}

/** Код клавиши → короткая подпись, как в играх. */
export function formatKey(code?: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  return code;
}

export function formatKeyList(codes?: string[]): string {
  if (!codes || codes.length === 0) return '—';
  return codes.map(formatKey).join('/');
}

export function formatKeys(bind: ActionBind): string {
  if (bind.keys) return `${formatKeyList(bind.keys.pos)} · ${formatKeyList(bind.keys.neg)}`;
  return formatKey(bind.key);
}

/** Сброс одного слота назначения к заводскому, соседний слот не трогаем. */
export function resetSlot(
  id: ActionId,
  slot: 'pad' | 'key' | 'key-pos' | 'key-neg',
  current: ActionBind,
): Partial<ActionBind> {
  const def = DEFAULT_MAP[id];
  if (slot === 'pad') return { pad: def.pad ? { ...def.pad } : undefined };
  if (slot === 'key') return { key: def.key };
  const cur = current.keys ?? { pos: [], neg: [] };
  const keys = def.keys ?? { pos: [], neg: [] };
  if (slot === 'key-pos') return { keys: { pos: [...keys.pos], neg: [...cur.neg] } };
  return { keys: { pos: [...cur.pos], neg: [...keys.neg] } };
}

/** Ось с клавиш: нажата + → +1, − → −1, иначе 0. */
export function axisFromKeys(held: ReadonlySet<string>, keys?: KeyPair): number {
  if (!keys) return 0;
  const pos = keys.pos.some((k) => held.has(k));
  const neg = keys.neg.some((k) => held.has(k));
  if (pos === neg) return 0;
  return pos ? 1 : -1;
}

export function axisFromPad(axes: readonly number[], pad?: PadBind): number | null {
  if (!pad || pad.kind !== 'axis') return null;
  let v = axes[pad.index] ?? 0;
  if (pad.invert) v = -v;
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}
