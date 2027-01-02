import { useRef, type PointerEvent } from 'react';

type StickProps = {
  label: string;
  axis: 'y' | 'xy';
  x: number;
  y: number;
  scale: number;
  onChange: (x: number, y: number) => void;
};

/** Стик: pointer capture, центр при отпускании. */
export function Stick({ label, axis, x, y, scale, onChange }: StickProps) {
  const box = useRef<HTMLDivElement | null>(null);

  const apply = (ev: PointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = ((ev.clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((ev.clientY - r.top) / r.height) * 2 - 1);
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    onChange(axis === 'y' ? 0 : cx, cy);
  };

  const size = Math.round(132 * (scale / 100));

  return (
    <div className="stick-wrap">
      <div className="stick-wrap__label">{label}</div>
      <div
        ref={box}
        className="stick"
        style={{ width: size, height: size }}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          apply(ev);
        }}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId)) apply(ev);
        }}
        onPointerUp={() => onChange(0, 0)}
        onPointerCancel={() => onChange(0, 0)}
        role="application"
        aria-label={label}
      >
        <span
          className="stick__knob"
          style={{
            left: `${((axis === 'y' ? 0 : x) + 1) * 50}%`,
            top: `${(1 - y) * 50}%`,
          }}
        />
      </div>
    </div>
  );
}
