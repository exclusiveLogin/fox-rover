import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import EspStatus from '../EspStatus';
import { apiJson, apiPost } from '../app/api';
import { ExpoChart } from '../features/settings/ExpoChart';

type DriveSettings = {
  expo: number;
  deadzone: number;
  limit: number;
  pan_speed: number;
  osd: boolean;
  scene: Record<string, number>;
  motion: Record<string, number>;
  poi: Record<string, number>;
};

const MODE_KEY = 'fox-stick-mode';
const SCALE_KEY = 'fox-stick-scale';
const OSD_KEY = 'fox-osd';

/** Настройки F: ход на Pi, стики в localStorage, виджеты OTA. */
export default function Settings() {
  const [saved, setSaved] = useState<DriveSettings | null>(null);
  const [draft, setDraft] = useState<DriveSettings | null>(null);
  const [mode, setMode] = useState(() => localStorage.getItem(MODE_KEY) ?? 'dual');
  const [scale, setScale] = useState(() => Number(localStorage.getItem(SCALE_KEY) ?? 100));
  const [osd, setOsd] = useState(() => localStorage.getItem(OSD_KEY) !== '0');
  const [savedLocal, setSavedLocal] = useState({ mode, scale, osd });

  useEffect(() => {
    void apiJson<{ settings: DriveSettings }>('/api/settings').then((r) => {
      setSaved(r.settings);
      setDraft(r.settings);
    });
  }, []);

  const dirty = useMemo(() => {
    if (!draft || !saved) return false;
    return (
      JSON.stringify(draft) !== JSON.stringify(saved) ||
      mode !== savedLocal.mode ||
      scale !== savedLocal.scale ||
      osd !== savedLocal.osd
    );
  }, [draft, saved, mode, scale, osd, savedLocal]);

  const save = async () => {
    if (!draft) return;
    const r = (await apiPost('/api/settings', { ...draft, osd })) as { settings: DriveSettings };
    setSaved(r.settings);
    setDraft(r.settings);
    localStorage.setItem(MODE_KEY, mode);
    localStorage.setItem(SCALE_KEY, String(scale));
    localStorage.setItem(OSD_KEY, osd ? '1' : '0');
    setSavedLocal({ mode, scale, osd });
  };

  if (!draft) return <main className="settings">загрузка…</main>;

  const setNum = (key: keyof DriveSettings, value: number) => {
    setDraft({ ...draft, [key]: value });
  };

  return (
    <main className="settings">
      <h1 className="hero__title">Настройки</h1>
      <p className="hero__lead">
        <Link to="/settings/map">Назначения вводов</Link>
      </p>
      {dirty ? (
        <button type="button" className="btn btn--primary" onClick={() => void save()}>
          Сохранить
        </button>
      ) : null}

      <section>
        <h2>Управление</h2>
        <label>
          режим стиков
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="dual">два</option>
            <option value="single">один</option>
          </select>
        </label>
        <label>
          масштаб {scale}%
          <input type="range" min={25} max={175} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
        </label>
        <label>
          скорость PAN {draft.pan_speed} мс
          <input
            type="range"
            min={30}
            max={3000}
            value={draft.pan_speed}
            onChange={(e) => setNum('pan_speed', Number(e.target.value))}
          />
        </label>
        <label>
          expo {Math.round(draft.expo * 100)}
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(draft.expo * 100)}
            onChange={(e) => setNum('expo', Number(e.target.value) / 100)}
          />
        </label>
        <label>
          лимит {Math.round(draft.limit * 1000)}
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(draft.limit * 1000)}
            onChange={(e) => setNum('limit', Number(e.target.value) / 1000)}
          />
        </label>
        <ExpoChart y={0.4} x={-0.2} />
      </section>

      <section>
        <h2>OSD</h2>
        <label>
          <input type="checkbox" checked={osd} onChange={(e) => setOsd(e.target.checked)} /> показывать OSD
        </label>
        <p className="hero__lead">URL стрима: /cam/stream</p>
      </section>

      <section>
        <h2>Scene</h2>
        {(
          [
            ['canny_low', 'Canny low', 0, 255],
            ['canny_high', 'Canny high', 0, 255],
            ['hough_thresh', 'Hough порог', 1, 200],
            ['hough_min_len', 'Hough длина', 1, 200],
            ['hough_max_gap', 'Hough разрыв', 0, 80],
            ['horizon_deg', 'угол горизонта', 1, 45],
            ['wall_tol', 'допуск стен', 1, 45],
            ['smooth', 'сглаживание', 1, 15],
            ['interval_ms', 'интервал мс', 40, 500],
          ] as const
        ).map(([key, label, min, max]) => (
          <label key={key}>
            {label} {draft.scene[key] ?? 0}
            <input
              type="range"
              min={min}
              max={max}
              value={draft.scene[key] ?? 0}
              onChange={(e) => setDraft({ ...draft, scene: { ...draft.scene, [key]: Number(e.target.value) } })}
            />
          </label>
        ))}
      </section>
      <section>
        <h2>Motion</h2>
        {(
          [
            ['thresh', 'порог', 1, 255],
            ['min_area', 'мин. область', 1, 2000],
            ['blur', 'blur', 1, 15],
            ['dilate', 'dilate', 0, 8],
          ] as const
        ).map(([key, label, min, max]) => (
          <label key={key}>
            {label} {draft.motion[key] ?? 0}
            <input
              type="range"
              min={min}
              max={max}
              value={draft.motion[key] ?? 0}
              onChange={(e) => setDraft({ ...draft, motion: { ...draft.motion, [key]: Number(e.target.value) } })}
            />
          </label>
        ))}
      </section>
      <section>
        <h2>POI</h2>
        {(
          [
            ['min_frames', 'мин. кадров', 1, 20],
            ['radius', 'радиус', 4, 80],
            ['hold', 'удержание', 1, 30],
            ['noise', 'шум', 0, 40],
            ['min_size', 'мин. размер', 1, 80],
            ['max_size', 'макс. размер', 20, 400],
            ['max_zones', 'макс. зон', 1, 12],
          ] as const
        ).map(([key, label, min, max]) => (
          <label key={key}>
            {label} {draft.poi[key] ?? 0}
            <input
              type="range"
              min={min}
              max={max}
              value={draft.poi[key] ?? 0}
              onChange={(e) => setDraft({ ...draft, poi: { ...draft.poi, [key]: Number(e.target.value) } })}
            />
          </label>
        ))}
        <label>
          EMA поз {draft.poi.ema_pos ?? 0.4}
          <input
            type="range"
            min={5}
            max={95}
            value={Math.round((draft.poi.ema_pos ?? 0.4) * 100)}
            onChange={(e) => setDraft({ ...draft, poi: { ...draft.poi, ema_pos: Number(e.target.value) / 100 } })}
          />
        </label>
        <label>
          EMA разм {draft.poi.ema_size ?? 0.3}
          <input
            type="range"
            min={5}
            max={95}
            value={Math.round((draft.poi.ema_size ?? 0.3) * 100)}
            onChange={(e) => setDraft({ ...draft, poi: { ...draft.poi, ema_size: Number(e.target.value) / 100 } })}
          />
        </label>
        <label>
          цвет горизонта
          <input
            type="color"
            defaultValue="#ffb347"
            onChange={(e) => {
              const cur = JSON.parse(localStorage.getItem('fox-cv-colors') ?? '{}') as Record<string, string>;
              localStorage.setItem('fox-cv-colors', JSON.stringify({ ...cur, horizon: e.target.value }));
            }}
          />
        </label>
        <label>
          цвет сетки
          <input
            type="color"
            defaultValue="#7ec8ff"
            onChange={(e) => {
              const cur = JSON.parse(localStorage.getItem('fox-cv-colors') ?? '{}') as Record<string, string>;
              localStorage.setItem('fox-cv-colors', JSON.stringify({ ...cur, grid: e.target.value }));
            }}
          />
        </label>
        <label>
          цвет стен
          <input
            type="color"
            defaultValue="#9dffb0"
            onChange={(e) => {
              const cur = JSON.parse(localStorage.getItem('fox-cv-colors') ?? '{}') as Record<string, string>;
              localStorage.setItem('fox-cv-colors', JSON.stringify({ ...cur, walls: e.target.value }));
            }}
          />
        </label>
      </section>

      <section id="ota">
        <h2>OTA</h2>
        <EspStatus id="rover" name="ESP32-S3 · нижний уровень" chip="esp32s3" />
        <EspStatus id="cam" name="ESP32-CAM" chip="esp32cam" />
      </section>
    </main>
  );
}
