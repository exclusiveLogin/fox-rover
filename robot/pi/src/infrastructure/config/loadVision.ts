/**
 * Конфиг зрения: камера ↔ стрим ↔ подвес. Файл robot/pi/vision.json.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_AXIS_X,
  DEFAULT_AXIS_Y,
  type AxisLimits,
} from '../../domain/servo/axis.js';
import { piPackageRoot } from './loadEnv.js';

export type CamBind = {
  id: string;
  stream: string;
};

export type PanBind = {
  x: AxisLimits;
  y: AxisLimits;
};

export type VisionConfig = {
  cam: CamBind;
  pan: PanBind;
};

export const DEFAULT_VISION: VisionConfig = {
  cam: { id: 'espcam', stream: '/cam/stream' },
  pan: { x: { ...DEFAULT_AXIS_X }, y: { ...DEFAULT_AXIS_Y } },
};

function asAxis(raw: unknown, fallback: AxisLimits): AxisLimits {
  const src = raw && typeof raw === 'object' ? (raw as Partial<AxisLimits>) : {};
  const min = Number(src.min_deg ?? fallback.min_deg);
  const max = Number(src.max_deg ?? fallback.max_deg);
  const home = Number(src.home_deg ?? fallback.home_deg);
  const channel = Number(src.channel ?? fallback.channel);
  return {
    channel: Number.isFinite(channel) ? Math.max(0, Math.min(15, Math.round(channel))) : fallback.channel,
    min_deg: Number.isFinite(min) ? min : fallback.min_deg,
    max_deg: Number.isFinite(max) ? max : fallback.max_deg,
    home_deg: Number.isFinite(home) ? home : fallback.home_deg,
    invert: Boolean(src.invert),
  };
}

export function visionPath(): string {
  return process.env.FOX_VISION_PATH ?? resolve(piPackageRoot(), 'vision.json');
}

export function loadVision(path = visionPath()): VisionConfig {
  if (!existsSync(path)) return structuredClone(DEFAULT_VISION);
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as {
      cam?: Partial<CamBind>;
      pan?: { x?: unknown; y?: unknown };
    };
    return {
      cam: {
        id: typeof raw.cam?.id === 'string' && raw.cam.id ? raw.cam.id : DEFAULT_VISION.cam.id,
        stream:
          typeof raw.cam?.stream === 'string' && raw.cam.stream
            ? raw.cam.stream
            : DEFAULT_VISION.cam.stream,
      },
      pan: {
        x: asAxis(raw.pan?.x, DEFAULT_VISION.pan.x),
        y: asAxis(raw.pan?.y, DEFAULT_VISION.pan.y),
      },
    };
  } catch {
    return structuredClone(DEFAULT_VISION);
  }
}
