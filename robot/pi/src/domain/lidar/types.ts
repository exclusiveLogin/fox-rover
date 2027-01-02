/** Нормализованный скан. Домен не знает UART. */

export type ScanPoint = {
  angle_deg: number;
  range_mm: number;
};

export type Lidar360View = {
  online: boolean;
  fake: boolean;
  rpm: number | null;
  hz: number | null;
  stamp_ms: number | null;
  points: ScanPoint[];
};

export type LidarLinearView = {
  online: boolean;
  fake: boolean;
  enabled: boolean;
  range_mm: number | null;
  stamp_ms: number | null;
};

export type LidarSnapshot = {
  scan360: Lidar360View;
  linear: LidarLinearView;
};
