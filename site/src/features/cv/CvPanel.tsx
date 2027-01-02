import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_COLORS,
  DEFAULT_LAYERS,
  DEFAULT_MOTION,
  DEFAULT_POI,
  DEFAULT_SCENE,
  MOTION_LAYER_IDS,
  SCENE_LAYER_IDS,
  type CvColors,
  type CvLayers,
  type CvToggles,
  type LayerId,
  type MotionParams,
  type PoiParams,
  type SceneParams,
} from './cvTypes';
import { loadOpenCv, type CvApi, type CvMat } from './loadOpenCv';
import { runCvFrame, type LayerPreviews, type PoiTrack } from './pipeline';

const LAYER_KEY = 'fox-cv-layers';
const TOGGLE_KEY = 'fox-cv-toggles';
const COLOR_KEY = 'fox-cv-colors';
const GRAY_KEY = 'fox-cv-gray';

const LAYER_LABEL: Record<LayerId, string> = {
  edges: 'Edges',
  lines: 'Lines',
  horizon: 'Horizon',
  grid: 'Grid',
  walls: 'Walls',
  mask: 'Mask',
  contours: 'Contours',
  bb: 'BB',
  poi: 'POI',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

/** 0 — цвет, 100 — полный ч/б только у Base. */
function loadGray(): number {
  const raw = localStorage.getItem(GRAY_KEY);
  if (raw != null) {
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.min(100, Math.max(0, Math.round(n)));
  }
  try {
    const layers = JSON.parse(localStorage.getItem(LAYER_KEY) ?? '{}') as { gray?: boolean };
    if (layers.gray) return 100;
  } catch {
    /* старый ключ слоя можно не читать */
  }
  return 0;
}

type CvPanelProps = {
  media: HTMLImageElement | HTMLVideoElement | null;
  scene: SceneParams;
  motion: MotionParams;
  poi: PoiParams;
  onMotion: (n: number, poi: number) => void;
  onBase: (on: boolean) => void;
  onDesat: (amount: number) => void;
};

type CvPanelParts = {
  overlay: ReactNode;
  dock: ReactNode;
};

/** Контейнеры CV на месте, слои группами ниже. Превью слоя видно, только когда группа на экране. */
export function useCvPanel({ media, scene, motion, poi, onMotion, onBase, onDesat }: CvPanelProps): CvPanelParts {
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const work = useRef<HTMLCanvasElement | null>(null);
  const cvRef = useRef<CvApi | null>(null);
  const prevGray = useRef<CvMat | null>(null);
  const tracks = useRef<PoiTrack[]>([]);
  const onMotionRef = useRef(onMotion);
  onMotionRef.current = onMotion;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [solo, setSolo] = useState<LayerId | 'base' | null>(null);
  const [toggles, setToggles] = useState<CvToggles>(() =>
    loadJson(TOGGLE_KEY, { base: true, scene: false, motion: false, poi: false }),
  );
  const [layers, setLayers] = useState<CvLayers>(() => loadJson(LAYER_KEY, DEFAULT_LAYERS));
  const [gray, setGray] = useState(loadGray);
  const [colors] = useState<CvColors>(() => loadJson(COLOR_KEY, DEFAULT_COLORS));
  const previewRefs = useRef<Partial<Record<LayerId, HTMLCanvasElement | null>>>({});
  const visibleGroups = useRef({ scene: false, motion: false, poi: false });
  const [shown, setShown] = useState({ scene: false, motion: false, poi: false });
  const groupRefs = useRef<{ scene: HTMLDivElement | null; motion: HTMLDivElement | null; poi: HTMLDivElement | null }>({
    scene: null,
    motion: null,
    poi: null,
  });

  useEffect(() => {
    void loadOpenCv()
      .then((cv) => {
        cvRef.current = cv;
        setReady(true);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'cv'));
  }, []);

  useEffect(() => {
    localStorage.setItem(TOGGLE_KEY, JSON.stringify(toggles));
    onBase(solo === 'base' ? true : toggles.base);
  }, [toggles, solo, onBase]);

  useEffect(() => {
    localStorage.setItem(GRAY_KEY, String(gray));
    /* Ползунок красит только Base, слои Scene/Motion остаются цветными. */
    onDesat(gray / 100);
  }, [gray, onDesat]);

  useEffect(() => {
    localStorage.setItem(LAYER_KEY, JSON.stringify(layers));
  }, [layers]);

  const activeLayers = useMemo(() => {
    if (!solo || solo === 'base') return layers;
    const next = { ...DEFAULT_LAYERS };
    (Object.keys(next) as LayerId[]).forEach((id) => {
      next[id] = id === solo;
    });
    return next;
  }, [layers, solo]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const cv = cvRef.current;
      const canvas = overlay.current;
      const srcCanvas = work.current;
      if (!cv || !canvas || !srcCanvas || !media) return;
      if (t - last < scene.interval_ms) return;
      last = t;
      const w =
        media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth || media.width;
      const h =
        media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight || media.height;
      if (!w || !h) return;
      srcCanvas.width = w;
      srcCanvas.height = h;
      const ctx = srcCanvas.getContext('2d');
      if (!ctx) return;
      try {
        ctx.drawImage(media, 0, 0, w, h);
      } catch {
        return;
      }
      const runScene = solo && solo !== 'base' ? SCENE_LAYER_IDS.includes(solo) : toggles.scene;
      const runMotion = solo && solo !== 'base' ? MOTION_LAYER_IDS.includes(solo) : toggles.motion;
      const runPoi = solo === 'poi' || toggles.poi;
      try {
        const inView = (el: HTMLElement | null) => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.height > 0 && r.bottom > 48 && r.top < window.innerHeight - 48;
        };
        const vis = {
          scene: inView(groupRefs.current.scene),
          motion: inView(groupRefs.current.motion),
          poi: inView(groupRefs.current.poi),
        };
        const prevVis = visibleGroups.current;
        if (prevVis.scene !== vis.scene || prevVis.motion !== vis.motion || prevVis.poi !== vis.poi) {
          visibleGroups.current = vis;
          setShown(vis);
        }
        const previews: LayerPreviews = {};
        const take = (ids: LayerId[], on: boolean) => {
          if (!on) return;
          ids.forEach((id) => {
            const el = previewRefs.current[id];
            if (el) previews[id] = el;
          });
        };
        take(SCENE_LAYER_IDS, vis.scene);
        take(MOTION_LAYER_IDS, vis.motion);
        take(['poi'], vis.poi);
        const out = runCvFrame({
          cv,
          source: srcCanvas,
          overlay: canvas,
          toggles: { base: toggles.base, scene: runScene, motion: runMotion, poi: runPoi },
          layers: activeLayers,
          scene,
          motion,
          poi,
          colors,
          prevGray: prevGray.current,
          tracks: tracks.current,
          previews,
        });
        prevGray.current?.delete();
        prevGray.current = out.gray;
        tracks.current = out.tracks;
        onMotionRef.current(out.result.motionCount, out.result.poiCount);
      } catch {
        /* кадр пропускаем */
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      prevGray.current?.delete();
      prevGray.current = null;
    };
  }, [media, scene, motion, poi, toggles, activeLayers, colors, solo]);

  const tile = (id: 'base' | 'scene' | 'motion' | 'poi', label: string) => {
    const on = id === 'base' ? toggles.base : toggles[id];
    const isSolo = solo === id || (id !== 'base' && solo && (id === 'scene' ? SCENE_LAYER_IDS : id === 'motion' ? MOTION_LAYER_IDS : ['poi']).includes(solo));
    return (
      <button
        type="button"
        aria-label={label}
        className={`cv-tile${on ? ' cv-tile--on' : ''}${isSolo ? ' cv-tile--solo' : ''}`}
        onClick={() => {
          if (id === 'base') setToggles((s) => ({ ...s, base: !s.base }));
          else setToggles((s) => ({ ...s, [id]: !s[id] }));
        }}
      >
        <span>{label}</span>
        <span
          className="cv-tile__eye"
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            setSolo((cur) => (cur === id ? null : id === 'base' ? 'base' : id === 'poi' ? 'poi' : id === 'scene' ? 'edges' : 'bb'));
          }}
        >
          solo
        </span>
      </button>
    );
  };

  const layerTile = (id: LayerId) => {
    const group = id === 'poi' ? 'poi' : MOTION_LAYER_IDS.includes(id) ? 'motion' : 'scene';
    const previewOn = shown[group];
    return (
    <button
      key={id}
      type="button"
      aria-label={id === 'poi' ? 'слой POI' : LAYER_LABEL[id]}
      aria-pressed={layers[id]}
      className={`cv-layer${layers[id] ? ' cv-layer--on' : ''}${solo === id ? ' cv-layer--solo' : ''}`}
      onClick={() => setLayers((s) => ({ ...s, [id]: !s[id] }))}
    >
      <canvas
        className={`cv-layer__prev${previewOn ? '' : ' cv-layer__prev--wait'}`}
        data-cv-preview={previewOn ? '1' : '0'}
        width={120}
        height={90}
        hidden={!previewOn}
        ref={(el) => {
          previewRefs.current[id] = el;
        }}
      />
      <span className="cv-layer__name">{LAYER_LABEL[id]}</span>
      <span
        className="cv-layer__solo"
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          setSolo((cur) => (cur === id ? null : id));
        }}
      >
        solo
      </span>
    </button>
    );
  };

  return {
    overlay: (
      <div className="cv" data-cv-ready={ready ? '1' : '0'}>
        <canvas ref={overlay} className="cv__overlay" />
        <canvas ref={work} className="cv__work" hidden />
      </div>
    ),
    dock: (
      <div className="cv__dock">
        <div className="cv__status">{ready ? 'CV ready' : error || 'CV загрузка…'}</div>
        <div className="cv__tiles">
          {tile('base', 'Base')}
          {tile('scene', 'Scene')}
          {tile('motion', 'Motion')}
          {tile('poi', 'POI')}
        </div>
        <label className="cv__gray">
          Gray
          <input
            type="range"
            min={0}
            max={100}
            value={gray}
            aria-label="Gray"
            onChange={(e) => setGray(Number(e.target.value))}
          />
          <span>{gray}%</span>
        </label>
        <div
          className="cv__group"
          data-cv-group="scene"
          ref={(el) => {
            groupRefs.current.scene = el;
          }}
        >
          <div className="cv__group-title">слои Scene</div>
          <div className="cv__layers">{SCENE_LAYER_IDS.map(layerTile)}</div>
        </div>
        <div
          className="cv__group"
          data-cv-group="motion"
          ref={(el) => {
            groupRefs.current.motion = el;
          }}
        >
          <div className="cv__group-title">слои Motion</div>
          <div className="cv__layers">{MOTION_LAYER_IDS.map(layerTile)}</div>
        </div>
        <div
          className="cv__group"
          data-cv-group="poi"
          ref={(el) => {
            groupRefs.current.poi = el;
          }}
        >
          <div className="cv__group-title">слой POI</div>
          <div className="cv__layers">{layerTile('poi')}</div>
        </div>
      </div>
    ),
  };
}
