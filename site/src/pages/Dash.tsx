import { useEffect, useRef, useState } from 'react';
import type { SnapshotView } from '../features/osd/OsdOverlay';

type Row = { t: number; left: number; right: number; rssi: number | null; heap: number | null };

/** Дашборд: live-ряды и хвост лога сессии. */
export default function Dash() {
  const [rows, setRows] = useState<Row[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/ws`);
    sock.onmessage = (ev) => {
      try {
        const snap = JSON.parse(String(ev.data)) as SnapshotView;
        const row: Row = {
          t: Date.now(),
          left: snap.drive.left,
          right: snap.drive.right,
          rssi: snap.s3.rssi,
          heap: snap.s3.heap_kb,
        };
        setRows((prev) => [...prev.slice(-119), row]);
        setLog((prev) =>
          [`${new Date().toLocaleTimeString()} L${row.left} R${row.right} ${snap.state}`, ...prev].slice(0, 40),
        );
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

  const last = rows[rows.length - 1];

  return (
    <main className="dash">
      <h1 className="hero__title">Дашборд</h1>
      <p className="hero__lead">
        L {last?.left ?? '—'} · R {last?.right ?? '—'} · RSSI {last?.rssi ?? '—'} · heap {last?.heap ?? '—'}
      </p>
      <canvas ref={canvas} width={640} height={180} className="dash__chart" aria-label="ряды left/right" />
      <ol className="dash__log">
        {log.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </main>
  );
}
