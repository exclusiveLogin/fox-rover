type PanScalesProps = {
  x: number;
  y: number;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
};

function pct(value: number, min: number, max: number): number {
  const span = Math.max(1, max - min);
  return Math.min(100, Math.max(0, ((value - min) / span) * 100));
}

/** Шкалы подвеса по краям выбранной камеры: X снизу, Y справа, курсор — текущий угол. */
export function PanScales({
  x,
  y,
  xMin = 0,
  xMax = 180,
  yMin = 0,
  yMax = 180,
}: PanScalesProps) {
  const xPct = pct(x, xMin, xMax);
  const yPct = pct(y, yMin, yMax);
  return (
    <div className="pan-scales">
      <div className="pan-scales__x" aria-label={`подвес X ${Math.round(x)}°`}>
        <span>X {Math.round(x)}°</span>
        <i style={{ left: `${xPct}%` }} />
      </div>
      <div className="pan-scales__y" aria-label={`подвес Y ${Math.round(y)}°`}>
        <span>Y {Math.round(y)}°</span>
        <i style={{ bottom: `${yPct}%` }} />
      </div>
    </div>
  );
}
