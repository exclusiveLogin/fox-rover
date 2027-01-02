import { useEffect, useMemo, useState } from 'react';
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
        <p className="hero__lead">Каркас слайдеров оживёт в CV.</p>
        <label>
          Canny low {draft.scene.canny_low}
          <input
            type="range"
            min={0}
            max={255}
            value={draft.scene.canny_low}
            onChange={(e) => setDraft({ ...draft, scene: { ...draft.scene, canny_low: Number(e.target.value) } })}
          />
        </label>
      </section>
      <section>
        <h2>Motion</h2>
        <label>
          порог {draft.motion.thresh}
          <input
            type="range"
            min={0}
            max={255}
            value={draft.motion.thresh}
            onChange={(e) => setDraft({ ...draft, motion: { ...draft.motion, thresh: Number(e.target.value) } })}
          />
        </label>
      </section>
      <section>
        <h2>POI</h2>
        <label>
          мин. кадров {draft.poi.min_frames}
          <input
            type="range"
            min={1}
            max={20}
            value={draft.poi.min_frames}
            onChange={(e) => setDraft({ ...draft, poi: { ...draft.poi, min_frames: Number(e.target.value) } })}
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
