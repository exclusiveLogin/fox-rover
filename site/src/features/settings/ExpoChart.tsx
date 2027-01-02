import { useEffect, useRef } from 'react';
import { previewAxis } from '../pult/mixerPreview';

/** Две кривые expo: газ и руль, точка текущего значения. */
export function ExpoChart({ y, x }: { y: number; x: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#888';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    const draw = (color: string) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const raw = -1 + (2 * i) / 40;
        const out = previewAxis(raw).expo;
        const px = ((raw + 1) / 2) * w;
        const py = ((1 - out) / 2) * h;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };
    draw('#d95204');
    draw('#3a7bd5');

    const mark = (raw: number, color: string) => {
      const out = previewAxis(raw).expo;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(((raw + 1) / 2) * w, ((1 - out) / 2) * h, 4, 0, Math.PI * 2);
      ctx.fill();
    };
    mark(y, '#d95204');
    mark(x, '#3a7bd5');
  }, [y, x]);

  return <canvas ref={ref} className="expo-chart" width={280} height={160} aria-label="график expo" />;
}
