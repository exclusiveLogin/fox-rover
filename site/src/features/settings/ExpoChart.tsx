import { useEffect, useRef } from 'react';
import { applyDeadzone, applyExpo, type MixerPreviewCfg } from '../pult/mixerPreview';

type ExpoChartProps = {
  cfg: MixerPreviewCfg;
  x: number;
  y: number;
};

/** График expo X/Y: линейный эталон, deadzone, живые точки стика. */
export function ExpoChart({ cfg, x, y }: ExpoChartProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    const pad = 16;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#111';
    ctx.fillRect(0, 0, w, h);

    const px = (raw: number) => pad + ((raw + 1) / 2) * (w - pad * 2);
    const py = (out: number) => pad + ((1 - out) / 2) * (h - pad * 2);

    ctx.strokeStyle = 'rgba(128,128,128,0.35)';
    ctx.beginPath();
    ctx.moveTo(px(0), pad);
    ctx.lineTo(px(0), h - pad);
    ctx.moveTo(pad, py(0));
    ctx.lineTo(w - pad, py(0));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(128,128,128,0.45)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(px(-1), py(-1));
    ctx.lineTo(px(1), py(1));
    ctx.stroke();
    ctx.setLineDash([]);

    const dz = cfg.deadzone;
    ctx.fillStyle = 'rgba(217,82,4,0.12)';
    ctx.fillRect(px(-dz), pad, px(dz) - px(-dz), h - pad * 2);

    const curve = (expo: number, color: string, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const raw = -1 + (2 * i) / 48;
        const out = applyExpo(applyDeadzone(raw, cfg.deadzone), expo) * cfg.limit;
        if (i === 0) ctx.moveTo(px(raw), py(out));
        else ctx.lineTo(px(raw), py(out));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    curve(cfg.expo_y, '#d95204', []);
    curve(cfg.expo_x, '#3a7bd5', [5, 3]);

    const mark = (raw: number, expo: number, color: string) => {
      const out = applyExpo(applyDeadzone(raw, cfg.deadzone), expo) * cfg.limit;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px(raw), py(out), 5, 0, Math.PI * 2);
      ctx.fill();
    };
    mark(y, cfg.expo_y, '#d95204');
    mark(x, cfg.expo_x, '#3a7bd5');
  }, [cfg, x, y]);

  return <canvas ref={ref} className="expo-chart" width={320} height={220} aria-label="график expo" />;
}
