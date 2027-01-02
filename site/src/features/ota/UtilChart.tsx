type Sample = Record<string, number | null | undefined>;

type UtilChartProps = {
  samples: Sample[];
  pick: (s: Sample) => number | null | undefined;
  label: string;
  max?: number;
};

/** Спарклайн утилизации. Пустые точки пропускаем, значения не выдумываем. */
export function UtilChart({ samples, pick, label, max }: UtilChartProps) {
  const vals = samples.map(pick).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (vals.length < 2) {
    return <p className="esp__hint">{label}: мало точек</p>;
  }
  const lo = Math.min(...vals);
  const hi = Math.max(max ?? lo, ...vals);
  const span = Math.max(hi - lo, 1);
  const w = 240;
  const h = 48;
  const pts = vals
    .map((v, i) => {
      const x = (i / Math.max(1, vals.length - 1)) * w;
      const y = h - 3 - ((v - lo) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const last = vals[vals.length - 1];
  return (
    <div className="esp__util">
      <span className="esp__util-label">
        {label} · {last}
      </span>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="48" role="img" aria-label={label}>
        <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={pts} />
      </svg>
    </div>
  );
}
