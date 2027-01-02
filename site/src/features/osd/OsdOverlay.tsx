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
  pan: { deg: number };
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
    <div className="osd" aria-hidden={!on}>
      <div className="osd__c osd__tl">
        <div className={rssiClass(s3?.rssi ?? null)}>S3 RSSI {dash(s3?.rssi)}</div>
        <div>S3 {dash(s3?.ip)}</div>
        <div>CAM {dash(cam?.ip)}</div>
        <div className={rssiClass(cam?.rssi ?? null)}>CAM RSSI {dash(cam?.rssi)}</div>
      </div>
      <div className="osd__c osd__tr">
        <div>S3 up {dash(s3?.uptime_s)}</div>
        <div>Pi up {dash(snap?.pi_uptime_s)}</div>
        <div className={heapClass(s3?.heap_kb ?? null)}>S3 heap {dash(s3?.heap_kb)}</div>
        <div>Pi heap {dash(snap?.pi_heap_kb)}</div>
        <div>PSRAM {dash(cam?.psram_mb)}</div>
      </div>
      <div className="osd__c osd__bl">
        <div>
          L {dash(snap?.drive.left)} R {dash(snap?.drive.right)}
        </div>
        <div>MOT {dash(mot)}%</div>
        <div>CV {motion ?? '—'}</div>
        <div>PAN {dash(snap?.pan.deg)}°</div>
      </div>
      <div className="osd__c osd__br">
        <div>LED {cam?.led === null || cam?.led === undefined ? '—' : cam.led ? 'ON' : 'OFF'}</div>
        <div>stream {dash(cam?.stream_clients)}</div>
        <div>{snap?.state ?? '—'}</div>
        <div>fw {dash(s3?.fw)}</div>
      </div>
    </div>
  );
}
