import { useEffect, useMemo, useRef, useState } from 'react';
import { apiPost } from '../app/api';
import { Stick } from '../features/pult/Stick';
import { PanScales } from '../features/pult/PanScales';
import { DEFAULT_PREVIEW, previewMix, type MixerPreviewCfg } from '../features/pult/mixerPreview';
import { VideoStage } from '../features/video/VideoStage';
import type { SnapshotView } from '../features/osd/OsdOverlay';
import { useCvPanel } from '../features/cv/CvPanel';
import { useControl } from '../app/control';
import { useGamepad } from '../features/gamepad/useGamepad';
import {
  axisFromKeys,
  axisFromPad,
  loadMap,
  uiVisible,
  type InputMap,
} from '../features/input/inputMap';
import {
  DEFAULT_MOTION,
  DEFAULT_POI,
  DEFAULT_SCENE,
  type MotionParams,
  type PoiParams,
  type SceneParams,
} from '../features/cv/cvTypes';

const SCALE_KEY = 'fox-stick-scale';
const MODE_KEY = 'fox-stick-mode';

function loadNum(key: string, fallback: number): number {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

type Span = { min: number; max: number } | null;

function bump(range: Span, v: number): Span {
  if (!range) return { min: v, max: v };
  return { min: Math.min(range.min, v), max: Math.max(range.max, v) };
}

function spanText(range: Span, digits = 2): string {
  if (!range) return '—';
  return `${range.min.toFixed(digits)}…${range.max.toFixed(digits)}`;
}

/** Пульт F: видео, стики поверх кадра, подвес XY, jog, стоп, CV. */
export default function Pult() {
  const [snap, setSnap] = useState<SnapshotView | null>(null);
  const [wsOk, setWsOk] = useState(false);
  const [cvOpen, setCvOpen] = useState(false);
  const [fs, setFs] = useState(false);
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });
  const ctl = useControl();
  const locked = ctl.loaded && ctl.mode !== 'control';
  const pultRef = useRef<HTMLElement | null>(null);
  const [osdOn, setOsdOn] = useState(true);
  const [mode, setMode] = useState<'dual' | 'single'>(() =>
    localStorage.getItem(MODE_KEY) === 'single' ? 'single' : 'dual',
  );
  const [scale, setScale] = useState(() => Math.min(175, Math.max(25, loadNum(SCALE_KEY, 100))));
  const [lx, setLx] = useState(0);
  const [ly, setLy] = useState(0);
  const [rx, setRx] = useState(0);
  const [panX, setPanX] = useState(90);
  const [panY, setPanY] = useState(90);
  const [gimbalX, setGimbalX] = useState(0);
  const [gimbalY, setGimbalY] = useState(0);
  const [panSpeed, setPanSpeed] = useState(400);
  const panHold = useRef({ x: 90, y: 90 });
  panHold.current = { x: panX, y: panY };
  const [webcam, setWebcam] = useState(false);
  const [baseOn, setBaseOn] = useState(true);
  const [desat, setDesat] = useState(0);
  const [media, setMedia] = useState<HTMLImageElement | HTMLVideoElement | null>(null);
  const [scene, setScene] = useState<SceneParams>(DEFAULT_SCENE);
  const [motion, setMotion] = useState<MotionParams>(DEFAULT_MOTION);
  const [poi, setPoi] = useState<PoiParams>(DEFAULT_POI);
  const [cvMotion, setCvMotion] = useState('—');
  const [mixer, setMixer] = useState<MixerPreviewCfg>(DEFAULT_PREVIEW);
  const [rawX, setRawX] = useState<Span>(null);
  const [rawY, setRawY] = useState<Span>(null);
  const [outL, setOutL] = useState<Span>(null);
  const [outR, setOutR] = useState<Span>(null);
  const drive = useRef({ x: 0, y: 0 });
  const rangePrimed = useRef(false);
  const held = useRef(new Set<string>());
  const pad = useGamepad(mode);
  const padBtn = useRef({ stop: false, estop: false });
  const [map, setMap] = useState<InputMap>(() => loadMap());
  const [keyTick, setKeyTick] = useState(0);

  const keyXY = useMemo(() => {
    void keyTick;
    return {
      x: axisFromKeys(held.current, map.drive_x.keys),
      y: axisFromKeys(held.current, map.drive_y.keys),
    };
  }, [keyTick, map]);

  const xy = useMemo(() => {
    if (pad.connected) return pad.drive;
    if (keyXY.x !== 0 || keyXY.y !== 0) return keyXY;
    if (mode === 'single') return { x: lx, y: ly };
    return { x: rx, y: ly };
  }, [mode, lx, ly, rx, pad.connected, pad.drive, keyXY]);

  const mix = previewMix(xy.x, xy.y, mixer);

  useEffect(() => {
    drive.current = xy;
    if (!rangePrimed.current) {
      rangePrimed.current = true;
      if (mix.x.raw === 0 && mix.y.raw === 0) return;
    }
    setRawX((r) => bump(r, mix.x.raw));
    setRawY((r) => bump(r, mix.y.raw));
    setOutL((r) => bump(r, mix.left));
    setOutR((r) => bump(r, mix.right));
  }, [xy, mix.x.raw, mix.y.raw, mix.left, mix.right]);

  useEffect(() => {
    const sync = () => setMap(loadMap());
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
    };
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.repeat) return;
      held.current.add(ev.code);
      setKeyTick((n) => n + 1);
      if (map.stop.key && ev.code === map.stop.key) {
        setLx(0);
        setLy(0);
        setRx(0);
        void apiPost('/stop').catch(() => undefined);
      }
      if (map.estop.key && ev.code === map.estop.key) void apiPost('/estop').catch(() => undefined);
    };
    const onUp = (ev: KeyboardEvent) => {
      held.current.delete(ev.code);
      setKeyTick((n) => n + 1);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, [map]);

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode);
  }, [mode]);

  useEffect(() => {
    localStorage.setItem(SCALE_KEY, String(scale));
  }, [scale]);

  useEffect(() => {
    void fetch('/api/settings', { credentials: 'include' })
      .then((r) => r.json())
      .then((body: {
        settings?: {
          pan_speed?: number;
          osd?: boolean;
          deadzone?: number;
          limit?: number;
          expo?: number;
          expo_x?: number;
          expo_y?: number;
          scene?: Partial<SceneParams>;
          motion?: Partial<MotionParams>;
          poi?: Partial<PoiParams>;
        };
      }) => {
        const s = body.settings;
        if (!s) return;
        if (s.pan_speed) setPanSpeed(s.pan_speed);
        if (s.osd === false) setOsdOn(false);
        if (s.scene) setScene({ ...DEFAULT_SCENE, ...s.scene });
        if (s.motion) setMotion({ ...DEFAULT_MOTION, ...s.motion });
        if (s.poi) setPoi({ ...DEFAULT_POI, ...s.poi });
        setMixer({
          deadzone: s.deadzone ?? DEFAULT_PREVIEW.deadzone,
          limit: s.limit ?? DEFAULT_PREVIEW.limit,
          expo_x: s.expo_x ?? s.expo ?? DEFAULT_PREVIEW.expo_x,
          expo_y: s.expo_y ?? s.expo ?? DEFAULT_PREVIEW.expo_y,
        });
      })
      .catch(() => undefined);
    const localOsd = localStorage.getItem('fox-osd');
    if (localOsd === '0') setOsdOn(false);
    const localMode = localStorage.getItem(MODE_KEY);
    if (localMode === 'single' || localMode === 'dual') setMode(localMode);
    const localScale = Number(localStorage.getItem(SCALE_KEY));
    if (Number.isFinite(localScale) && localScale >= 25) setScale(Math.min(175, localScale));
  }, []);

  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/ws`);
    sock.onopen = () => setWsOk(true);
    sock.onclose = () => setWsOk(false);
    sock.onmessage = (ev) => {
      try {
        setSnap(JSON.parse(String(ev.data)) as SnapshotView);
      } catch {
        /* кадр битый — ждём следующий */
      }
    };
    return () => sock.close();
  }, []);

  useEffect(() => {
    const send = () => {
      const { x, y } = drive.current;
      void apiPost('/drive', { x, y }).catch(() => undefined);
    };
    send();
    const t = window.setInterval(send, 250);
    return () => window.clearInterval(t);
  }, [xy.x, xy.y]);

  useEffect(() => {
    if (pad.stop && !padBtn.current.stop) {
      setLx(0);
      setLy(0);
      setRx(0);
      void apiPost('/stop').catch(() => undefined);
    }
    if (pad.estop && !padBtn.current.estop) {
      void apiPost('/estop').catch(() => undefined);
    }
    padBtn.current = { stop: pad.stop, estop: pad.estop };
  }, [pad.stop, pad.estop]);

  useEffect(() => {
    const keyX = axisFromKeys(held.current, map.pan_x.keys);
    const keyY = axisFromKeys(held.current, map.pan_y.keys);
    const padX = pad.connected ? (axisFromPad(pad.axes, map.pan_x.pad) ?? 0) : 0;
    const padY = pad.connected ? (axisFromPad(pad.axes, map.pan_y.pad) ?? 0) : 0;
    const vx = Math.abs(gimbalX) > 0.08 ? gimbalX : keyX !== 0 ? keyX : padX;
    const vy = Math.abs(gimbalY) > 0.08 ? gimbalY : keyY !== 0 ? keyY : padY;
    if (Math.abs(vx) < 0.08 && Math.abs(vy) < 0.08) return;
    const t = window.setInterval(() => {
      const cur = panHold.current;
      const nextX = Math.max(0, Math.min(180, Math.round(cur.x + vx * 4)));
      const nextY = Math.max(0, Math.min(180, Math.round(cur.y + vy * 4)));
      if (nextX === cur.x && nextY === cur.y) return;
      setPanX(nextX);
      setPanY(nextY);
      void apiPost('/pan', { x: nextX, y: nextY, speed: panSpeed }).catch(() => undefined);
    }, 80);
    return () => window.clearInterval(t);
  }, [keyTick, pad.connected, pad.axes, map.pan_x.keys, map.pan_x.pad, map.pan_y.keys, map.pan_y.pad, gimbalX, gimbalY, panSpeed]);

  useEffect(() => {
    if (!snap) return;
    if (Math.abs(gimbalX) > 0.08 || Math.abs(gimbalY) > 0.08) return;
    if (typeof snap.pan.x === 'number') setPanX(snap.pan.x);
    if (typeof snap.pan.y === 'number') setPanY(snap.pan.y);
  }, [snap, gimbalX, gimbalY]);

  const stickX = pad.connected ? pad.drive.x : keyXY.x !== 0 ? keyXY.x : mode === 'single' ? lx : rx;
  const stickY = pad.connected ? pad.drive.y : keyXY.y !== 0 ? keyXY.y : ly;
  const link = wsOk ? (snap?.s3.online ? 'S3 на связи' : 'WS есть, S3 молчит') : 'Подключение…';
  const showY = uiVisible(map, 'drive_y');
  const showX = uiVisible(map, 'drive_x');

  /* Стики уходят под сцену, если оверлеем закрывают больше ~25% её площади. */
  const STICKS_MAX_COVER = 0.25;
  const stickPx = Math.round(120 * (scale / 100));
  const stickCount =
    (mode === 'dual' && showY ? 1 : 0) +
    (uiVisible(map, 'pan_x') || uiVisible(map, 'pan_y') ? 1 : 0) +
    (mode === 'single' ? (showX || showY ? 1 : 0) : showX ? 1 : 0);
  const sticksArea = stickCount * stickPx * (stickPx + 22);
  const cover = stageBox.w > 0 && stageBox.h > 0 ? sticksArea / (stageBox.w * stageBox.h) : 0;
  const sticksBelow = cover > STICKS_MAX_COVER;

  useEffect(() => {
    const onFs = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const exitFs = () => {
    setFs(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };

  useEffect(() => {
    if (!fs) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitFs();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fs]);

  const enterFs = () => {
    setFs(true);
    void pultRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const cv = useCvPanel({
    media,
    scene,
    motion,
    poi,
    onMotion: (n, p) => setCvMotion(`mot ${n} poi ${p}`),
    onBase: setBaseOn,
    onDesat: setDesat,
  });

  const overlay = (
    <div className={`joysticks-overlay${mode === 'single' ? ' joysticks-overlay--single' : ''}`}>
      {mode === 'dual' && showY ? (
        <Stick
          overlay={!sticksBelow}
          label="газ"
          axis="y"
          x={0}
          y={stickY}
          scale={scale}
          onChange={(_x, y) => setLy(y)}
        />
      ) : null}
      {uiVisible(map, 'pan_x') || uiVisible(map, 'pan_y') ? (
        <Stick
          overlay={!sticksBelow}
          label="подвес"
          axis="xy"
          x={gimbalX}
          y={gimbalY}
          scale={scale}
          onChange={(x, y) => {
            setGimbalX(x);
            setGimbalY(y);
          }}
        />
      ) : (
        <span />
      )}
      {(mode === 'single' ? showX || showY : showX) ? (
        <Stick
          overlay={!sticksBelow}
          label={mode === 'single' ? 'XY' : 'руль'}
          axis={mode === 'single' ? 'xy' : 'x'}
          x={stickX}
          y={stickY}
          scale={scale}
          onChange={(x, y) => {
            if (mode === 'single') {
              setLx(x);
              setLy(y);
            } else setRx(x);
          }}
        />
      ) : null}
    </div>
  );

  const cvAcc = (
    <div className="cv-acc">
      <button
        type="button"
        className="btn cv-acc__toggle"
        aria-expanded={cvOpen}
        aria-controls="cv-acc-body"
        onClick={() => setCvOpen((v) => !v)}
      >
        {cvOpen ? '▾ Превью CV' : '▸ Превью CV'}
      </button>
      {cvOpen ? cv.dock : null}
    </div>
  );

  return (
    <main className={`pult${fs ? ' pult--fs' : ''}`} ref={pultRef}>
      <div className="pult__status">
        {link}
        {snap?.estop ? ' · ESTOP' : ''}
        {snap?.cam.online ? ' · CAM онлайн' : ' · CAM офлайн'}
        {pad.connected ? ' · пад' : ''}
        {locked ? ' · наблюдение (без управления)' : ''}
        <button
          type="button"
          className="btn pult__fs-btn"
          aria-label={fs ? 'выйти из полноэкранного режима' : 'полноэкранный режим'}
          onClick={fs ? exitFs : enterFs}
        >
          {fs ? '⤢ выйти' : '⛶ во весь экран'}
        </button>
      </div>
      <VideoStage
        snap={snap}
        osdOn={osdOn}
        baseOn={baseOn}
        desat={desat}
        webcam={webcam}
        motionOsd={cvMotion}
        showStream={uiVisible(map, 'stream')}
        showPhoto={uiVisible(map, 'cam_photo')}
        showLed={uiVisible(map, 'cam_led')}
        onMedia={setMedia}
        sticks={locked || sticksBelow ? null : overlay}
        sticksBelow={!locked && sticksBelow ? overlay : null}
        compact={!locked && sticksBelow}
        onStageBox={(w, h) => setStageBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))}
        overlay={
          <>
            {cv.overlay}
            <PanScales x={snap?.pan.x ?? panX} y={snap?.pan.y ?? panY} />
          </>
        }
        dock={cvAcc}
      />
      {uiVisible(map, 'webcam') ? (
        <div className="pult__row">
          <label className="pult__check">
            <input
              type="checkbox"
              aria-label="вебка"
              checked={webcam}
              onChange={(e) => setWebcam(e.target.checked)}
            />{' '}
            вебка: камера этого устройства
          </label>
        </div>
      ) : null}
      <div className="pult__row">
        <label className="pult__check">
          <input type="checkbox" checked={osdOn} onChange={(e) => setOsdOn(e.target.checked)} /> OSD
        </label>
        <label className="pult__check">
          <input
            type="checkbox"
            checked={mode === 'single'}
            onChange={(e) => setMode(e.target.checked ? 'single' : 'dual')}
          />{' '}
          один стик
        </label>
        <label>
          размер стиков {scale}%
          <input
            type="range"
            min={25}
            max={175}
            value={scale}
            aria-label="размер стиков"
            onChange={(e) => setScale(Number(e.target.value))}
          />
        </label>
      </div>
      <div className={`pult__axes${locked ? ' muted' : ''}`}>
        <div>
          Y {mix.y.raw.toFixed(2)} → {mix.y.expo.toFixed(2)}
        </div>
        <div>
          X {mix.x.raw.toFixed(2)} → {mix.x.expo.toFixed(2)}
        </div>
        <div>
          L {mix.left} · R {mix.right}
        </div>
        <div>
          сырой X {spanText(rawX)} · Y {spanText(rawY)}
        </div>
        <div>
          выход L {spanText(outL, 0)} · R {spanText(outR, 0)}
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setRawX(null);
            setRawY(null);
            setOutL(null);
            setOutR(null);
          }}
        >
          Сброс диапазона
        </button>
        <div className="pwm">
          <span>L</span>
          <i style={{ width: `${Math.min(100, Math.abs(snap?.drive.left ?? 0) / 10)}%` }} />
          <span>R</span>
          <i style={{ width: `${Math.min(100, Math.abs(snap?.drive.right ?? 0) / 10)}%` }} />
        </div>
      </div>
      <div className={`pult__btns${locked ? ' muted' : ''}`}>
        <button type="button" className="btn" onClick={() => void apiPost('/jog', { side: 'left', dir: 1 })}>
          Jog L+
        </button>
        <button type="button" className="btn" onClick={() => void apiPost('/jog', { side: 'left', dir: -1 })}>
          Jog L−
        </button>
        <button type="button" className="btn" onClick={() => void apiPost('/jog', { side: 'right', dir: 1 })}>
          Jog R+
        </button>
        <button type="button" className="btn" onClick={() => void apiPost('/jog', { side: 'right', dir: -1 })}>
          Jog R−
        </button>
        {uiVisible(map, 'stop') ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setLx(0);
              setLy(0);
              setRx(0);
              void apiPost('/stop');
            }}
          >
            STOP
          </button>
        ) : null}
        <button type="button" className="btn" onClick={() => void apiPost('/demo/start')}>
          Demo
        </button>
        <button type="button" className="btn" onClick={() => void apiPost('/demo/stop')}>
          Demo стоп
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => void apiPost('/stop-mode', { stop_mode: snap?.drive.stop_mode ? 0 : 1 })}
        >
          {snap?.drive.stop_mode ? 'ручник' : 'выбег'}
        </button>
        {uiVisible(map, 'estop') ? (
          <button type="button" className="btn btn--danger" onClick={() => void apiPost('/estop')}>
            Estop
          </button>
        ) : null}
      </div>
    </main>
  );
}
