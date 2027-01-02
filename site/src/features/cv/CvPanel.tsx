import { useEffect, useMemo, useRef, useState } from 'react';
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
import { runCvFrame, type PoiTrack } from './pipeline';

const LAYER_KEY = 'fox-cv-layers';
const TOGGLE_KEY = 'fox-cv-toggles';
const COLOR_KEY = 'fox-cv-colors';

const LAYER_LABEL: Record<LayerId, string> = {
  gray: 'Gray',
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

type CvPanelProps = {
  media: HTMLImageElement | HTMLVideoElement | null;
  scene: SceneParams;
  motion: MotionParams;
  poi: PoiParams;
  onMotion: (n: number, poi: number) => void;
  onBase: (on: boolean) => void;
  onDesat: (on: boolean) => void;
};

/** Плитки CV, overlay canvas и цикл обработки кадра. */
export function CvPanel({ media, scene, motion, poi, onMotion, onBase, onDesat }: CvPanelProps) {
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
  const [colors] = useState<CvColors>(() => loadJson(COLOR_KEY, DEFAULT_COLORS));
  const [preview, setPreview] = useState<string>('');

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
    onDesat(toggles.motion);
  }, [toggles, solo, onBase, onDesat]);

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
        });
        prevGray.current?.delete();
        prevGray.current = out.gray;
        tracks.current = out.tracks;
        onMotionRef.current(out.result.motionCount, out.result.poiCount);
        setPreview(canvas.toDataURL('image/jpeg', 0.3));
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
        {preview && id !== 'base' ? <img src={preview} alt="" className="cv-tile__prev" /> : null}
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

  return (
    <div className="cv" data-cv-ready={ready ? '1' : '0'}>
      <canvas ref={overlay} className="cv__overlay" />
      <canvas ref={work} className="cv__work" hidden />
      <div className="cv__status">{ready ? 'CV ready' : error || 'CV загрузка…'}</div>
      <div className="cv__tiles">
        {tile('base', 'Base')}
        {tile('scene', 'Scene')}
        {tile('motion', 'Motion')}
        {tile('poi', 'POI')}
      </div>
      <div className="cv__layers">
        {SCENE_LAYER_IDS.concat(MOTION_LAYER_IDS, ['poi']).map((id) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={layers[id]}
              onChange={(e) => setLayers((s) => ({ ...s, [id]: e.target.checked }))}
            />{' '}
            {LAYER_LABEL[id]}
          </label>
        ))}
      </div>
    </div>
  );
}
