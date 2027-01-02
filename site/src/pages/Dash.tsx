import { useEffect, useRef, useState } from 'react';
import { apiPost } from '../app/api';
import type { SnapshotView } from '../features/osd/OsdOverlay';

type Row = { t: number; left: number; right: number; rssi: number | null; heap: number | null };
type LogLine = { id: number; text: string };

/** Хвост лога сессии: старые строки вытесняются с головы. */
const LOG_CAP = 80;

/** Часы с миллисекундами — WS идёт чаще секунды. */
function clock(t: number): string {
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

/** FIFO: новая строка в хвост, при переполнении снимаем голову. */
function pushFifo(prev: LogLine[], line: LogLine, cap: number): LogLine[] {
  if (prev.length < cap) return [...prev, line];
  return [...prev.slice(prev.length - cap + 1), line];
}

function drawScan(
  canvas: HTMLCanvasElement,
  points: { angle_deg: number; range_mm: number }[],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const maxMm = 4000;
  const scale = (Math.min(w, h) / 2 - 8) / maxMm;
  ctx.strokeStyle = '#333';
  ctx.beginPath();
  ctx.arc(cx, cy, maxMm * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#d95204';
  for (const p of points) {
    const rad = ((p.angle_deg - 90) * Math.PI) / 180;
    const r = Math.min(maxMm, p.range_mm) * scale;
    ctx.fillRect(cx + Math.cos(rad) * r, cy + Math.sin(rad) * r, 2, 2);
  }
}

/** Дашборд: live-ряды, лог сессии, сканы лидаров. */
export default function Dash() {
  const [rows, setRows] = useState<Row[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [snap, setSnap] = useState<SnapshotView | null>(null);
  const [linearOn, setLinearOn] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scan = useRef<HTMLCanvasElement | null>(null);
  const logBox = useRef<HTMLOListElement | null>(null);
  const lastSig = useRef('');
  const seq = useRef(0);

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/ws`);
    sock.onmessage = (ev) => {
      try {
        const next = JSON.parse(String(ev.data)) as SnapshotView;
        setSnap(next);
        if (next.lidar) setLinearOn(next.lidar.linear.enabled);
        const row: Row = {
          t: Date.now(),
          left: next.drive.left,
          right: next.drive.right,
          rssi: next.s3.rssi,
          heap: next.s3.heap_kb,
        };
        setRows((prev) => [...prev.slice(-119), row]);
        const sig = `${row.left}|${row.right}|${next.state}`;
        if (sig !== lastSig.current) {
          lastSig.current = sig;
          const line: LogLine = {
            id: ++seq.current,
            text: `${clock(row.t)} L${row.left} R${row.right} ${next.state}`,
          };
          setLog((prev) => pushFifo(prev, line, LOG_CAP));
        }
      } catch {
        /* битый кадр */
      }
    };
    return () => sock.close();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const draw = (pick: (r: Row) => number, color: string, scale: number) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      rows.forEach((r, i) => {
        const x = (i / Math.max(1, rows.length - 1)) * c.width;
        const y = c.height / 2 - (pick(r) / scale) * (c.height / 2 - 4);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    draw((r) => r.left, '#d95204', 1000);
    draw((r) => r.right, '#3a7bd5', 1000);
  }, [rows]);

  useEffect(() => {
    if (scan.current) drawScan(scan.current, snap?.lidar?.scan360.points ?? []);
  }, [snap]);

  useEffect(() => {
    const el = logBox.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  const last = rows[rows.length - 1];
  const lidar = snap?.lidar;
  const scanLabel = !lidar
    ? 'лидар —'
    : lidar.scan360.online
      ? `360 ${lidar.scan360.fake ? 'фейк' : 'live'} ${lidar.scan360.points.length} тчк`
      : '360 офлайн';
  const linLabel = !lidar
    ? 'TS —'
    : !lidar.linear.enabled
      ? 'TS выкл'
      : lidar.linear.range_mm === null
        ? 'TS нет данных'
        : `TS ${lidar.linear.range_mm} мм`;

  return (
    <main className="dash">
      <h1 className="hero__title">Дашборд</h1>
      <p className="hero__lead">
        L {last?.left ?? '—'} · R {last?.right ?? '—'} · RSSI {last?.rssi ?? '—'} · heap {last?.heap ?? '—'}
      </p>
      <canvas ref={canvas} width={640} height={180} className="dash__chart" aria-label="ряды left/right" />
      <section className="dash__lidar">
        <p className="hero__lead">
          {scanLabel} · {linLabel}
        </p>
        <canvas
          ref={scan}
          width={320}
          height={320}
          className="dash__scan"
          aria-label="скан 360"
          data-lidar-points={lidar?.scan360.points.length ?? 0}
        />
        <label className="pult__check">
          <input
            type="checkbox"
            checked={linearOn}
            onChange={(e) => {
              const enabled = e.target.checked;
              setLinearOn(enabled);
              void apiPost('/api/lidar/linear', { enabled }).catch(() => setLinearOn(!enabled));
            }}
          />{' '}
          линейный TS01
        </label>
      </section>
      <ol className="dash__log" ref={logBox} data-log-count={log.length}>
        {log.map((line) => (
          <li key={line.id}>{line.text}</li>
        ))}
      </ol>
    </main>
  );
}
