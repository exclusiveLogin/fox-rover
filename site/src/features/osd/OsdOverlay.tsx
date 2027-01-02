/** OSD поверх видео. Пустые поля платы — тире, без выдумки. */
import type { ReactNode } from 'react';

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

/** Короткая подпись: <i> — имя, <b> — значение, тире без цвета. */
function Cell({ k, v, cls = '', minor = false }: { k: string; v: string; cls?: string; minor?: boolean }) {
  return (
    <span className={`osd__cell${minor ? ' osd__cell--minor' : ''}`}>
      <i className="osd__k">{k}</i>
      <b className={v === '—' ? 'osd__v osd__v--none' : `osd__v ${cls}`}>{v}</b>
    </span>
  );
}

function Group({ title, tone, children }: { title: string; tone?: string; children: ReactNode }) {
  return (
    <div className={`osd__group${tone ? ` osd__group--${tone}` : ''}`}>
      <span className="osd__title">{title}</span>
      {children}
    </div>
  );
}

export function OsdOverlay({
  snap,
  on,
  motion,
  mini = false,
}: {
  snap: SnapshotView | null;
  on: boolean;
  motion?: string;
  /** Уменьшенная сцена: второстепенные поля скрываются (CSS). */
  mini?: boolean;
}) {
  if (!on) return null;
  const s3 = snap?.s3;
  const cam = snap?.cam;
  const mot = snap ? Math.round((Math.abs(snap.drive.left) + Math.abs(snap.drive.right)) / 20) : null;
  const panX = snap?.pan.x ?? snap?.pan.deg;
  const led = cam?.led === null || cam?.led === undefined ? '—' : cam.led ? 'ON' : 'OFF';

  return (
    <div className={`osd osd--bar${mini ? ' osd--mini' : ''}`} aria-hidden={!on}>
      <Group title="S3" tone={s3?.online ? undefined : 'down'}>
        <Cell k="rssi" v={dash(s3?.rssi)} cls={rssiClass(s3?.rssi ?? null)} />
        <Cell k="heap" v={s3?.heap_kb === null || s3?.heap_kb === undefined ? '—' : `${s3.heap_kb}k`} cls={heapClass(s3?.heap_kb ?? null)} />
        <Cell k="up" v={dash(s3?.uptime_s)} minor />
        <Cell k="fw" v={dash(s3?.fw)} minor />
        <Cell k="ip" v={dash(s3?.ip)} minor />
      </Group>

      <Group title="CAM" tone={cam?.online ? undefined : 'down'}>
        <Cell k="rssi" v={dash(cam?.rssi)} cls={rssiClass(cam?.rssi ?? null)} />
        <Cell minor k="psram" v={cam?.psram_mb === null || cam?.psram_mb === undefined ? '—' : `${cam.psram_mb}M`} />
        <Cell k="led" v={led} />
        <Cell minor k="stream" v={dash(cam?.stream_clients)} />
        <Cell k="ip" v={dash(cam?.ip)} minor />
      </Group>

      <Group title="Pi">
        <Cell k="heap" v={snap?.pi_heap_kb === null || snap?.pi_heap_kb === undefined ? '—' : `${snap.pi_heap_kb}k`} />
        <Cell k="up" v={dash(snap?.pi_uptime_s)} minor />
        <Cell k="state" v={snap?.state ?? '—'} minor />
      </Group>

      <Group title="drive">
        <Cell k="L" v={dash(snap?.drive.left)} />
        <Cell k="R" v={dash(snap?.drive.right)} />
        <Cell k="mot" v={mot === null ? '—' : `${mot}%`} />
        <Cell k="pan" v={snap ? `${dash(panX)}°/${dash(snap.pan.y)}°` : '—'} />
        <Cell k="cv" v={motion ?? '—'} minor />
      </Group>
    </div>
  );
}
