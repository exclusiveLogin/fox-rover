/**
 * Snapshot OSD. Поля, которых ещё нет (CAM, PSRAM, CPU), отдаём null — не выдумываем.
 */

import type { DriveOut } from '../drive/driveService.js';
import type { PanState } from '../../domain/servo/pan.js';
import type { CamStatus } from '../../infrastructure/cam/camProxy.js';
import type { S3LinkState } from '../telemetry/s3Link.js';
import type { FsmState } from '../../domain/fsm/state.js';
import type { LidarSnapshot } from '../../domain/lidar/types.js';

export type SnapshotDto = {
  ok: true;
  state: FsmState;
  s3: {
    online: boolean;
    ip: string | null;
    rssi: number | null;
    heap_kb: number | null;
    uptime_s: number | null;
    fw: string | null;
  };
  cam: {
    online: boolean;
    ip: string | null;
    rssi: number | null;
    psram_mb: number | null;
    led: boolean | null;
    stream_clients: number | null;
  };
  drive: {
    left: number;
    right: number;
    stop_mode: number;
    cmd_left: number;
    cmd_right: number;
  };
  link_guard_trip: boolean;
  estop: boolean;
  frame_age_ms: number | null;
  pi_uptime_s: number;
  pi_heap_kb: number;
  pan: {
    deg: number;
    x: number;
    y: number;
    target: number;
    target_x: number;
    target_y: number;
    speed: number;
    moving: boolean;
    fake: boolean;
  };
  lidar: LidarSnapshot;
};

const EMPTY_LIDAR: LidarSnapshot = {
  scan360: { online: false, fake: false, rpm: null, hz: null, stamp_ms: null, points: [] },
  linear: { online: false, fake: false, enabled: false, range_mm: null, stamp_ms: null },
};

export function getSnapshot(opts: {
  state: FsmState;
  link: S3LinkState;
  drive: DriveOut;
  startedAt: number;
  pan: PanState & { fake: boolean };
  cam?: CamStatus;
  lidar?: LidarSnapshot;
}): SnapshotDto {
  const t = opts.link.telem;
  const hello = opts.link.hello;
  const age = opts.link.lastTelemAt ? Date.now() - opts.link.lastTelemAt : null;
  const flags = t?.flags ?? 0;
  return {
    ok: true,
    state: opts.state,
    s3: {
      online: Boolean(t && age !== null && age < 1000),
      ip: opts.link.s3Host,
      rssi: t ? t.rssi : null,
      heap_kb: t ? t.heapKb : null,
      uptime_s: null,
      fw: hello ? `${hello.fwMajor}.${hello.fwMinor}.${hello.fwPatch}` : null,
    },
    cam: {
      online: opts.cam?.online ?? false,
      ip: opts.cam?.ip ?? null,
      rssi: null,
      psram_mb: null,
      led: opts.cam?.led ?? null,
      stream_clients: opts.cam?.stream_clients ?? null,
    },
    drive: {
      left: t ? t.leftApplied : 0,
      right: t ? t.rightApplied : 0,
      stop_mode: t ? t.stopMode : opts.drive.stop_mode,
      cmd_left: opts.drive.left,
      cmd_right: opts.drive.right,
    },
    link_guard_trip: Boolean(flags & 0x01),
    estop: Boolean(flags & 0x02) || opts.state === 'estop',
    frame_age_ms: age,
    pi_uptime_s: Math.floor((Date.now() - opts.startedAt) / 1000),
    pi_heap_kb: Math.round(process.memoryUsage().heapUsed / 1024),
    pan: {
      deg: opts.pan.deg,
      x: opts.pan.x,
      y: opts.pan.y,
      target: opts.pan.target,
      target_x: opts.pan.target_x,
      target_y: opts.pan.target_y,
      speed: opts.pan.speed,
      moving: opts.pan.moving,
      fake: opts.pan.fake,
    },
    lidar: opts.lidar ?? EMPTY_LIDAR,
  };
}
