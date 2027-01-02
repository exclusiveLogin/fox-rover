/** OSD поверх видео. Пустые поля платы — тире, без выдумки. */

export type SnapshotView = {
  state: string;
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
  drive: { left: number; right: number; cmd_left: number; cmd_right: number; stop_mode: number };
  pi_uptime_s: number;
  pi_heap_kb: number;
  pan: { deg: number; x?: number; y?: number };
  link_guard_trip: boolean;
  estop: boolean;
  lidar?: {
    scan360: {
      online: boolean;
      fake: boolean;
      rpm: number | null;
      hz: number | null;
      points: { angle_deg: number; range_mm: number }[];
    };
    linear: {
      online: boolean;
      fake: boolean;
      enabled: boolean;
      range_mm: number | null;
    };
  };
};

function dash(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

function rssiClass(rssi: number | null): string {
  if (rssi === null) return '';
  if (rssi >= -60) return 'osd__ok';
  if (rssi >= -75) return 'osd__mid';
  return 'osd__bad';
}

function heapClass(kb: number | null): string {
  if (kb === null) return '';
  return kb < 40 ? 'osd__bad' : '';
}

export function OsdOverlay({
  snap,
  on,
  motion,
}: {
  snap: SnapshotView | null;
  on: boolean;
  motion?: string;
}) {
  if (!on) return null;
  const s3 = snap?.s3;
  const cam = snap?.cam;
  const mot = snap ? Math.round((Math.abs(snap.drive.left) + Math.abs(snap.drive.right)) / 20) : null;
  return (
    <div className="osd osd--bar" aria-hidden={!on}>
      <span className={rssiClass(s3?.rssi ?? null)}>S3 RSSI {dash(s3?.rssi)}</span>
      <span>S3 {dash(s3?.ip)}</span>
      <span>CAM {dash(cam?.ip)}</span>
      <span className={rssiClass(cam?.rssi ?? null)}>CAM RSSI {dash(cam?.rssi)}</span>
      <span>S3 up {dash(s3?.uptime_s)}</span>
      <span>Pi up {dash(snap?.pi_uptime_s)}</span>
      <span className={heapClass(s3?.heap_kb ?? null)}>S3 heap {dash(s3?.heap_kb)}</span>
      <span>Pi heap {dash(snap?.pi_heap_kb)}</span>
      <span>PSRAM {dash(cam?.psram_mb)}</span>
      <span>
        L {dash(snap?.drive.left)} R {dash(snap?.drive.right)}
      </span>
      <span>MOT {dash(mot)}%</span>
      <span>CV {motion ?? '—'}</span>
      <span>
        PAN {dash(snap?.pan.x ?? snap?.pan.deg)}°/{dash(snap?.pan.y)}°
      </span>
      <span>LED {cam?.led === null || cam?.led === undefined ? '—' : cam.led ? 'ON' : 'OFF'}</span>
      <span>stream {dash(cam?.stream_clients)}</span>
      <span>{snap?.state ?? '—'}</span>
      <span>fw {dash(s3?.fw)}</span>
    </div>
  );
}
