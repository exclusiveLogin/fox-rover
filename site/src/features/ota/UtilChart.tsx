type Sample = Record<string, number | null | undefined>;

type UtilChartProps = {
  samples: Sample[];
  pick: (s: Sample) => number | null | undefined;
  label: string;
};

/** Столбики утилизации (эквалайзер): во всю ширину карточки, последний столбик ярче.
 *  Пустые точки пропускаем, значения не выдумываем. */
export function UtilChart({ samples, pick, label }: UtilChartProps) {
  const vals = samples.map(pick).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (vals.length < 2) {
    return <p className="esp__hint">{label}: мало точек</p>;
  }
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = Math.max(hi - lo, 1);
  const last = vals[vals.length - 1];
  const lastIdx = vals.length - 1;
  return (
    <div className="esp__util">
      <span className="esp__util-label">
        {label} · {last}
      </span>
      <div className="esp__util-bars" role="img" aria-label={label}>
        {vals.map((v, i) => {
          const pct = 8 + ((v - lo) / span) * 92;
          return (
            <i
              key={i}
              className={`esp__util-bar${i === lastIdx ? ' esp__util-bar--last' : ''}`}
              style={{ height: `${pct.toFixed(1)}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}
