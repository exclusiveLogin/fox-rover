import { useEffect, useMemo, useRef, useState } from 'react';
import { apiPost } from '../app/api';
import { Stick } from '../features/pult/Stick';
import { previewAxis } from '../features/pult/mixerPreview';
import { VideoStage } from '../features/video/VideoStage';
import type { SnapshotView } from '../features/osd/OsdOverlay';
import { CvPanel } from '../features/cv/CvPanel';
import { useGamepad } from '../features/gamepad/useGamepad';
import { loadMap, uiVisible, type InputMap } from '../features/input/inputMap';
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

/** Пульт F: видео, стики, PAN, jog, стоп, CV. */
export default function Pult() {
  const [snap, setSnap] = useState<SnapshotView | null>(null);
  const [wsOk, setWsOk] = useState(false);
  const [osdOn, setOsdOn] = useState(true);
  const [mode, setMode] = useState<'dual' | 'single'>(() =>
    localStorage.getItem(MODE_KEY) === 'single' ? 'single' : 'dual',
  );
  const [scale, setScale] = useState(() => Math.min(175, Math.max(25, loadNum(SCALE_KEY, 100))));
  const [lx, setLx] = useState(0);
  const [ly, setLy] = useState(0);
  const [rx, setRx] = useState(0);
  const [pan, setPan] = useState(90);
  const [panSpeed, setPanSpeed] = useState(400);
  const [webcam, setWebcam] = useState(false);
  const [baseOn, setBaseOn] = useState(true);
  const [desat, setDesat] = useState(false);
  const [media, setMedia] = useState<HTMLImageElement | HTMLVideoElement | null>(null);
  const [scene, setScene] = useState<SceneParams>(DEFAULT_SCENE);
  const [motion, setMotion] = useState<MotionParams>(DEFAULT_MOTION);
  const [poi, setPoi] = useState<PoiParams>(DEFAULT_POI);
  const [cvMotion, setCvMotion] = useState('—');
  const drive = useRef({ x: 0, y: 0 });
  const pad = useGamepad(mode);
  const padBtn = useRef({ stop: false, estop: false });
  const [map, setMap] = useState<InputMap>(() => loadMap());

  const xy = useMemo(() => {
    if (pad.connected) return pad.drive;
    if (mode === 'single') return { x: lx, y: ly };
    return { x: rx, y: ly };
  }, [mode, lx, ly, rx, pad.connected, pad.drive]);

  useEffect(() => {
    drive.current = xy;
  }, [xy]);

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
      const key = ev.code;
      if (map.drive_xy.key && (key === 'KeyW' || key === 'ArrowUp')) setLy(1);
      if (key === 'KeyS' || key === 'ArrowDown') setLy(-1);
      if (key === 'KeyA' || key === 'ArrowLeft') setRx(-1);
      if (key === 'KeyD' || key === 'ArrowRight') setRx(1);
      if (map.stop.key && key === map.stop.key) {
        setLx(0);
        setLy(0);
        setRx(0);
        void apiPost('/stop').catch(() => undefined);
      }
      if (map.estop.key && key === map.estop.key) void apiPost('/estop').catch(() => undefined);
    };
    const onUp = (ev: KeyboardEvent) => {
      if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(ev.code)) setLy(0);
      if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) setRx(0);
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
          scene?: Partial<SceneParams>;
          motion?: Partial<MotionParams>;
          poi?: Partial<PoiParams>;
        };
      }) => {
        if (body.settings?.pan_speed) setPanSpeed(body.settings.pan_speed);
        if (body.settings?.osd === false) setOsdOn(false);
        if (body.settings?.scene) setScene({ ...DEFAULT_SCENE, ...body.settings.scene });
        if (body.settings?.motion) setMotion({ ...DEFAULT_MOTION, ...body.settings.motion });
        if (body.settings?.poi) setPoi({ ...DEFAULT_POI, ...body.settings.poi });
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

  const yPrev = previewAxis(xy.y);
  const xPrev = previewAxis(xy.x);
  const link = wsOk ? (snap?.s3.online ? 'S3 на связи' : 'WS есть, S3 молчит') : 'Подключение…';

  return (
    <main className="pult">
      <div className="pult__status">
        {link}
        {snap?.estop ? ' · ESTOP' : ''}
        {snap?.cam.online ? ' · CAM онлайн' : ' · CAM офлайн'}
        {pad.connected ? ' · пад' : ''}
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
        overlay={
          <CvPanel
            media={media}
            scene={scene}
            motion={motion}
            poi={poi}
            onMotion={(n, p) => setCvMotion(`mot ${n} poi ${p}`)}
            onBase={setBaseOn}
            onDesat={setDesat}
          />
        }
      />
      {uiVisible(map, 'webcam') ? (
        <div className="pult__row">
          <label className="pult__check">
            <input type="checkbox" checked={webcam} onChange={(e) => setWebcam(e.target.checked)} /> вебка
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
          масштаб {scale}%
          <input
            type="range"
            min={25}
            max={175}
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="pult__sticks">
        {mode === 'dual' ? (
          <>
            <Stick label="газ" axis="y" x={0} y={ly} scale={scale} onChange={(_x, y) => setLy(y)} />
            <Stick label="руль" axis="xy" x={rx} y={0} scale={scale} onChange={(x) => setRx(x)} />
          </>
        ) : (
          <Stick
            label="XY"
            axis="xy"
            x={lx}
            y={ly}
            scale={scale}
            onChange={(x, y) => {
              setLx(x);
              setLy(y);
            }}
          />
        )}
        <div className="pult__axes">
          <div>
            Y {yPrev.raw.toFixed(2)} → {yPrev.expo.toFixed(2)}
          </div>
          <div>
            X {xPrev.raw.toFixed(2)} → {xPrev.expo.toFixed(2)}
          </div>
          <div className="pwm">
            <span>L</span>
            <i style={{ width: `${Math.min(100, Math.abs(snap?.drive.left ?? 0) / 10)}%` }} />
            <span>R</span>
            <i style={{ width: `${Math.min(100, Math.abs(snap?.drive.right ?? 0) / 10)}%` }} />
          </div>
        </div>
      </div>
      <label className="pult__pan">
        PAN {pan}°
        <input
          type="range"
          min={0}
          max={180}
          value={pan}
          onChange={(e) => {
            const deg = Number(e.target.value);
            setPan(deg);
            void apiPost('/pan', { deg, speed: panSpeed }).catch(() => undefined);
          }}
        />
      </label>
      <div className="pult__btns">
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
