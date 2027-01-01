import { useMemo } from 'react';

/**
 * Кицунэ: сидящая лиса с девятью хвостами на фоне луны.
 * Хвосты считаются параметрически (осевой кубический безье + переменная толщина).
 * Тело — объединение фигур на общем userSpaceOnUse-градиенте, стыки не видны.
 */

type Tail = {
  angle: number;
  length: number;
  curl: number;
  width: number;
  opacity: number;
};

const TAILS: Tail[] = [
  { angle: -120, length: 230, curl: 36, width: 72, opacity: 0.46 },
  { angle: -100, length: 312, curl: 42, width: 90, opacity: 0.58 },
  { angle: -80, length: 382, curl: 48, width: 104, opacity: 0.7 },
  { angle: -59, length: 432, curl: 54, width: 116, opacity: 0.8 },
  { angle: -38, length: 460, curl: 58, width: 122, opacity: 0.9 },
  { angle: -16, length: 466, curl: 54, width: 120, opacity: 0.96 },
  { angle: 4, length: 428, curl: 54, width: 110, opacity: 0.88 },
  { angle: 16, length: 356, curl: 46, width: 98, opacity: 0.74 },
  { angle: 27, length: 260, curl: 32, width: 80, opacity: 0.56 },
];

const BASE = { x: 478, y: 574 };

function tailPath(baseX: number, baseY: number, t: Tail): string {
  const a = (t.angle * Math.PI) / 180;
  const a2 = ((t.angle + t.curl) * Math.PI) / 180;
  const L = t.length;

  const x0 = baseX;
  const y0 = baseY;
  const c1 = { x: x0 + Math.cos(a) * L * 0.38, y: y0 + Math.sin(a) * L * 0.38 };
  const c2 = {
    x: x0 + Math.cos(a) * L * 0.62 + Math.cos(a2) * L * 0.32,
    y: y0 + Math.sin(a) * L * 0.62 + Math.sin(a2) * L * 0.32,
  };
  const p3 = { x: c2.x + Math.cos(a2) * L * 0.34, y: c2.y + Math.sin(a2) * L * 0.34 };

  const N = 32;
  const left: string[] = [];
  const right: string[] = [];

  for (let i = 0; i <= N; i += 1) {
    const s = i / N;
    const m = 1 - s;
    const x = m * m * m * x0 + 3 * m * m * s * c1.x + 3 * m * s * s * c2.x + s * s * s * p3.x;
    const y = m * m * m * y0 + 3 * m * m * s * c1.y + 3 * m * s * s * c2.y + s * s * s * p3.y;

    const dx = 3 * m * m * (c1.x - x0) + 6 * m * s * (c2.x - c1.x) + 3 * s * s * (p3.x - c2.x);
    const dy = 3 * m * m * (c1.y - y0) + 6 * m * s * (c2.y - c1.y) + 3 * s * s * (p3.y - c2.y);
    const d = Math.hypot(dx, dy) || 1;

    const bulge = 0.7 + 0.3 * Math.sin(Math.PI * Math.min(1, s * 1.1));
    const w = (t.width * bulge * Math.pow(1 - s, 0.82)) / 2;

    const nx = (-dy / d) * w;
    const ny = (dx / d) * w;

    left.push(`${(x + nx).toFixed(1)},${(y + ny).toFixed(1)}`);
    right.push(`${(x - nx).toFixed(1)},${(y - ny).toFixed(1)}`);
  }

  return `M ${left[0]} L ${left.slice(1).join(' L ')} L ${right.reverse().join(' L ')} Z`;
}

/** Гладкая кривая через точки. tension=0 — ломаная, 1 — Catmull-Rom. */
function smooth(points: [number, number][], closed = false, tension = 1): string {
  const p = closed ? [points[points.length - 1], ...points, points[0], points[1]] : points;
  const at = (i: number) => p[Math.min(Math.max(i, 0), p.length - 1)];
  let d = `M ${at(0)[0]},${at(0)[1]}`;
  const end = closed ? p.length - 2 : p.length - 1;
  const k = tension / 6;
  for (let i = 0; i < end; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) * k;
    const c1y = p1[1] + (p2[1] - p0[1]) * k;
    const c2x = p2[0] - (p3[0] - p1[0]) * k;
    const c2y = p2[1] - (p3[1] - p1[1]) * k;
    d += ` C ${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return `${d}${closed ? ' Z' : ''}`;
}

/** Эллипс как набор точек (для «подушки» бедра). */
function ellipsePts(cx: number, cy: number, rx: number, ry: number, n = 12): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)] as [number, number];
  });
}

// ── геометрия лисы (профиль, морда влево) ────────────────────────────────

// голова: длинная морда, лоб, затылок
const HEAD: [number, number][] = [
  [168, 404], // кончик носа
  [226, 384], // переносица
  [272, 364], // переход ко лбу
  [312, 348], // лоб
  [346, 348], // темя
  [374, 368], // затылок
  [380, 402], // затылок вниз
  [344, 418], // щека
  [286, 412], // челюсть
  [222, 408], // губа
];

// шея + грудь + передние лапы — узкая вертикальная колонка
const CHEST: [number, number][] = [
  [340, 392], // горло сзади/шея
  [406, 400], // загривок
  [412, 452], // грудь верх
  [410, 520], // грудь
  [404, 590], // лапа
  [398, 646], // лапа низ
  [392, 664], // подушечка
  [364, 664], // подушечка спереди
  [356, 626], // подушечка верх
  [362, 560], // лапа спереди
  [356, 486], // грудь спереди
  [340, 430], // горло
  [322, 410], // под челюстью
];

// бедро — большая «подушка» сзади
const HAUNCH = ellipsePts(470, 570, 88, 98);

// спинной мостик от загривка к бедру
const BACK: [number, number][] = [
  [382, 392],
  [430, 414],
  [478, 462],
  [516, 522],
  [500, 560],
  [452, 528],
  [412, 470],
  [376, 424],
];

// уши — острые треугольники
const EAR_FRONT: [number, number][] = [
  [284, 356],
  [268, 286],
  [324, 342],
];

const EAR_BACK: [number, number][] = [
  [322, 342],
  [350, 272],
  [380, 372],
];

const EMBERS = Array.from({ length: 30 }, (_, i) => {
  const seed = (i * 9301 + 49297) % 233280;
  const r1 = seed / 233280;
  const r2 = ((i * 4583 + 17389) % 100000) / 100000;
  const r3 = ((i * 7717 + 31337) % 100000) / 100000;
  return {
    x: 330 + r1 * 420,
    y: 110 + r2 * 540,
    r: 1 + r3 * 2.6,
    dur: 7 + r1 * 9,
    delay: -r2 * 12,
    drift: (r3 - 0.5) * 46,
  };
});

export default function Kitsune() {
  const tails = useMemo(() => TAILS.map((t) => tailPath(BASE.x, BASE.y, t)), []);
  const head = useMemo(() => smooth(HEAD, true, 0.55), []);
  const chest = useMemo(() => smooth(CHEST, true, 0.6), []);
  const haunch = useMemo(() => smooth(HAUNCH, true, 1), []);
  const back = useMemo(() => smooth(BACK, true, 1), []);
  const earFront = useMemo(() => smooth(EAR_FRONT, true, 0.1), []);
  const earBack = useMemo(() => smooth(EAR_BACK, true, 0.1), []);

  return (
    <div className="kitsune" aria-hidden="true">
      <svg viewBox="40 40 840 670" className="kitsune__svg" role="presentation">
        <defs>
          <radialGradient id="fr-moon" cx="52%" cy="40%" r="62%">
            <stop offset="0%" stopColor="var(--moon-1)" stopOpacity="0.95" />
            <stop offset="52%" stopColor="var(--moon-2)" stopOpacity="0.5" />
            <stop offset="100%" stopColor="var(--moon-3)" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="fr-tail-1" gradientUnits="userSpaceOnUse" x1="478" y1="574" x2="920" y2="110">
            <stop offset="0%" stopColor="var(--tail-1)" />
            <stop offset="40%" stopColor="var(--tail-2)" />
            <stop offset="76%" stopColor="var(--tail-3)" />
            <stop offset="100%" stopColor="var(--tail-4)" />
          </linearGradient>

          <linearGradient id="fr-tail-2" gradientUnits="userSpaceOnUse" x1="478" y1="574" x2="880" y2="230">
            <stop offset="0%" stopColor="var(--tail-3)" />
            <stop offset="55%" stopColor="var(--tail-2)" />
            <stop offset="100%" stopColor="var(--tail-1)" />
          </linearGradient>

          <linearGradient id="fr-body" gradientUnits="userSpaceOnUse" x1="170" y1="240" x2="560" y2="680">
            <stop offset="0%" stopColor="var(--fox-1)" />
            <stop offset="55%" stopColor="var(--fox-2)" />
            <stop offset="100%" stopColor="var(--fox-3)" />
          </linearGradient>

          <radialGradient id="fr-eye" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--eye-1)" />
            <stop offset="42%" stopColor="var(--eye-2)" />
            <stop offset="100%" stopColor="var(--eye-2)" stopOpacity="0" />
          </radialGradient>

          <filter id="fr-soft" x="-45%" y="-45%" width="190%" height="190%">
            <feGaussianBlur stdDeviation="15" />
          </filter>

          <filter id="fr-cloud" x="-30%" y="-200%" width="160%" height="500%">
            <feGaussianBlur stdDeviation="12" />
          </filter>

          <filter id="fr-glow" x="-70%" y="-70%" width="240%" height="240%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* луна и ореол */}
        <circle cx="502" cy="286" r="300" fill="url(#fr-moon)" opacity="0.5" />
        <circle cx="502" cy="286" r="188" fill="url(#fr-moon)" />
        <circle cx="502" cy="286" r="188" fill="none" stroke="var(--moon-ring)" strokeWidth="1" opacity="0.45" />
        <circle cx="502" cy="286" r="228" fill="none" stroke="var(--moon-ring)" strokeWidth="1" opacity="0.18" />

        {/* облачные пряди перед луной */}
        <g opacity="0.5" fill="var(--bg)" filter="url(#fr-cloud)">
          <ellipse cx="430" cy="330" rx="170" ry="14" className="kitsune__cloud" />
          <ellipse cx="620" cy="398" rx="130" ry="11" className="kitsune__cloud" style={{ animationDelay: '3s' }} />
        </g>

        {/* звёзды */}
        <g fill="var(--star)" opacity="0.75">
          {[
            [86, 128, 1.7],
            [172, 68, 1.1],
            [760, 82, 1.9],
            [826, 190, 1.2],
            [656, 56, 1.0],
            [96, 292, 1.3],
            [840, 360, 1.5],
            [744, 486, 1.1],
            [70, 440, 1.2],
            [872, 592, 1.4],
            [614, 128, 0.9],
          ].map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} className="kitsune__star" style={{ animationDelay: `${i * 0.7}s` }} />
          ))}
        </g>

        {/* дымка хвостов */}
        <g filter="url(#fr-soft)" opacity="0.42">
          {tails.map((d, i) => (
            <path key={i} d={d} fill="url(#fr-tail-1)" opacity={TAILS[i].opacity} />
          ))}
        </g>

        {/* хвосты */}
        <g>
          {tails.map((d, i) => (
            <path
              key={i}
              d={d}
              fill={i % 3 === 1 ? 'url(#fr-tail-2)' : 'url(#fr-tail-1)'}
              opacity={TAILS[i].opacity}
              className="kitsune__tail"
              style={{ animationDelay: `${i * 0.28}s`, transformOrigin: `${BASE.x}px ${BASE.y}px` }}
            />
          ))}
        </g>

        {/* лиса */}
        <g className="kitsune__fox">
          <ellipse cx="400" cy="676" rx="230" ry="15" fill="var(--shadow-ink)" opacity="0.3" />

          <path d={earBack} fill="url(#fr-body)" />
          <path d={earFront} fill="url(#fr-body)" />
          <path d={back} fill="url(#fr-body)" />
          <path d={haunch} fill="url(#fr-body)" />
          <path d={chest} fill="url(#fr-body)" />
          <path d={head} fill="url(#fr-body)" />

          {/* контровой блик по внешней кромке спины */}
          <path
            d="M 434,414 C 470,442 496,480 512,516"
            fill="none"
            stroke="var(--fox-rim)"
            strokeWidth="2.2"
            opacity="0.28"
            strokeLinecap="round"
          />

          {/* глаз */}
          <ellipse cx="300" cy="382" rx="17" ry="9.5" fill="url(#fr-eye)" opacity="0.95" filter="url(#fr-glow)" />
          <ellipse cx="294" cy="381" rx="4.4" ry="3.8" fill="var(--eye-1)" />
          {/* блеск носа */}
          <circle cx="175" cy="402" r="3.4" fill="var(--fox-rim)" opacity="0.95" />
        </g>

        {/* искры */}
        <g>
          {EMBERS.map((e, i) => (
            <circle
              key={i}
              cx={e.x}
              cy={e.y}
              r={e.r}
              fill="var(--ember)"
              className="kitsune__ember"
              style={{
                animationDuration: `${e.dur}s`,
                animationDelay: `${e.delay}s`,
                ['--drift' as string]: `${e.drift}px`,
              }}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
