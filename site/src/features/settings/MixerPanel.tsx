import { useMemo, useState } from 'react';
import { Stick } from '../pult/Stick';
import { previewMix, type MixerPreviewCfg } from '../pult/mixerPreview';
import { ExpoChart } from './ExpoChart';

type Range = { min: number; max: number } | null;

type MixerPanelProps = {
  cfg: MixerPreviewCfg;
  onChange: (next: Partial<MixerPreviewCfg>) => void;
};

function bump(range: Range, v: number): Range {
  if (!range) return { min: v, max: v };
  return { min: Math.min(range.min, v), max: Math.max(range.max, v) };
}

function fmt(n: number): string {
  return n.toFixed(2);
}

function span(range: Range, digits = 2): string {
  if (!range) return '—';
  return `${range.min.toFixed(digits)}…${range.max.toFixed(digits)}`;
}

/** Интерактивный микшер: слайдеры expo, график, пробный стик, живые диапазоны. */
export function MixerPanel({ cfg, onChange }: MixerPanelProps) {
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [rawX, setRawX] = useState<Range>(null);
  const [rawY, setRawY] = useState<Range>(null);
  const [outL, setOutL] = useState<Range>(null);
  const [outR, setOutR] = useState<Range>(null);
  const mix = useMemo(() => previewMix(x, y, cfg), [x, y, cfg]);

  const move = (nx: number, ny: number) => {
    setX(nx);
    setY(ny);
    const next = previewMix(nx, ny, cfg);
    setRawX((r) => bump(r, next.x.raw));
    setRawY((r) => bump(r, next.y.raw));
    setOutL((r) => bump(r, next.left));
    setOutR((r) => bump(r, next.right));
  };

  const resetRange = () => {
    setRawX(null);
    setRawY(null);
    setOutL(null);
    setOutR(null);
  };

  return (
    <div className="mixer">
      <div className="mixer__board">
        <div className="mixer__expo">
          <label className="mixer__vslider">
            газ {Math.round(cfg.expo_y * 100)}
            <input
              aria-label="expo газ"
              type="range"
              min={-100}
              max={100}
              value={Math.round(cfg.expo_y * 100)}
              onChange={(e) => onChange({ expo_y: Number(e.target.value) / 100 })}
            />
          </label>
          <ExpoChart cfg={cfg} x={x} y={y} />
          <label className="mixer__vslider">
            руль {Math.round(cfg.expo_x * 100)}
            <input
              aria-label="expo руль"
              type="range"
              min={-100}
              max={100}
              value={Math.round(cfg.expo_x * 100)}
              onChange={(e) => onChange({ expo_x: Number(e.target.value) / 100 })}
            />
          </label>
        </div>
        <div className="mixer__live">
          <Stick label="проба XY" axis="xy" x={x} y={y} scale={100} spring={false} onChange={move} />
          <div className="mixer__nums">
            <div>
              Y {fmt(mix.y.raw)} → dz {fmt(mix.y.gated)} → expo {fmt(mix.y.expo)}
            </div>
            <div>
              X {fmt(mix.x.raw)} → dz {fmt(mix.x.gated)} → expo {fmt(mix.x.expo)}
            </div>
            <div>
              L {mix.left} · R {mix.right}
            </div>
            <div>
              сырой X {span(rawX)} · Y {span(rawY)}
            </div>
            <div>
              выход L {span(outL, 0)} · R {span(outR, 0)}
            </div>
            <div className="mixer__actions">
              <button type="button" className="btn" onClick={() => move(0, 0)}>
                В центр
              </button>
              <button type="button" className="btn" onClick={resetRange}>
                Сброс диапазона
              </button>
            </div>
          </div>
        </div>
      </div>
      <p className="hero__lead">
        Оранжевый — газ, синий — руль. Плюс expo мягкий центр, минус резкий. Полоса — deadzone.
        Пробный стик ход не шлёт: только график и диапазоны сигнала.
      </p>
    </div>
  );
}
