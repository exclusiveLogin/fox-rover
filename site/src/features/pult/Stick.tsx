import { useRef, type PointerEvent } from 'react';

type StickProps = {
  label: string;
  axis: 'y' | 'x' | 'xy';
  x: number;
  y: number;
  scale: number;
  overlay?: boolean;
  /** false — стик остаётся где отпустили, чтобы смотреть сигналы. */
  spring?: boolean;
  onChange: (x: number, y: number) => void;
};

/** Стик: pointer capture, центр при отпускании. overlay — поверх видео. */
export function Stick({ label, axis, x, y, scale, overlay = false, spring = true, onChange }: StickProps) {
  const box = useRef<HTMLDivElement | null>(null);

  const apply = (ev: PointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = ((ev.clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((ev.clientY - r.top) / r.height) * 2 - 1);
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    if (axis === 'y') onChange(0, cy);
    else if (axis === 'x') onChange(cx, 0);
    else onChange(cx, cy);
  };

  const size = Math.round((overlay ? 120 : 132) * (scale / 100));
  const knobX = axis === 'y' ? 0 : x;
  const knobY = axis === 'x' ? 0 : y;

  return (
    <div className={`stick-wrap${overlay ? ' stick-wrap--overlay' : ''}`}>
      <div className="stick-wrap__label">{label}</div>
      <div
        ref={box}
        className={`stick${overlay ? ' stick--overlay' : ''}`}
        style={{ width: size, height: size }}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          apply(ev);
        }}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId)) apply(ev);
        }}
        onPointerUp={() => {
          if (spring) onChange(0, 0);
        }}
        onPointerCancel={() => {
          if (spring) onChange(0, 0);
        }}
        role="application"
        aria-label={label}
      >
        {axis === 'y' ? <i className="stick__rail stick__rail--v" /> : null}
        {axis === 'x' ? <i className="stick__rail stick__rail--h" /> : null}
        <span
          className="stick__knob"
          style={{
            left: `${(knobX + 1) * 50}%`,
            top: `${(1 - knobY) * 50}%`,
          }}
        />
      </div>
    </div>
  );
}
