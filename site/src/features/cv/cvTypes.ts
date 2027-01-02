/** Параметры и слои CV. Канон: ui-parity C1–C15. */

export type SceneParams = {
  canny_low: number;
  canny_high: number;
  hough_thresh: number;
  hough_min_len: number;
  hough_max_gap: number;
  horizon_deg: number;
  wall_tol: number;
  smooth: number;
  interval_ms: number;
};

export type MotionParams = {
  thresh: number;
  min_area: number;
  blur: number;
  dilate: number;
};

export type PoiParams = {
  min_frames: number;
  radius: number;
  hold: number;
  noise: number;
  min_size: number;
  max_size: number;
  max_zones: number;
  ema_pos: number;
  ema_size: number;
};

export type CvColors = {
  horizon: string;
  grid: string;
  walls: string;
};

export type LayerId =
  | 'gray'
  | 'edges'
  | 'lines'
  | 'horizon'
  | 'grid'
  | 'walls'
  | 'mask'
  | 'contours'
  | 'bb'
  | 'poi';

export type CvToggles = {
  base: boolean;
  scene: boolean;
  motion: boolean;
  poi: boolean;
};

export type CvLayers = Record<LayerId, boolean>;

export const DEFAULT_SCENE: SceneParams = {
  canny_low: 40,
  canny_high: 120,
  hough_thresh: 40,
  hough_min_len: 30,
  hough_max_gap: 12,
  horizon_deg: 18,
  wall_tol: 16,
  smooth: 3,
  interval_ms: 100,
};

export const DEFAULT_MOTION: MotionParams = {
  thresh: 25,
  min_area: 80,
  blur: 5,
  dilate: 2,
};

export const DEFAULT_POI: PoiParams = {
  min_frames: 3,
  radius: 24,
  hold: 8,
  noise: 6,
  min_size: 12,
  max_size: 180,
  max_zones: 6,
  ema_pos: 0.4,
  ema_size: 0.3,
};

export const DEFAULT_COLORS: CvColors = {
  horizon: '#ffb347',
  grid: '#7ec8ff',
  walls: '#9dffb0',
};

export const DEFAULT_LAYERS: CvLayers = {
  gray: false,
  edges: true,
  lines: true,
  horizon: true,
  grid: false,
  walls: true,
  mask: true,
  contours: true,
  bb: true,
  poi: true,
};

export const SCENE_LAYER_IDS: LayerId[] = ['gray', 'edges', 'lines', 'horizon', 'grid', 'walls'];
export const MOTION_LAYER_IDS: LayerId[] = ['mask', 'contours', 'bb'];
