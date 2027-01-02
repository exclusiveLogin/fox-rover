import { useEffect, useRef, useState } from 'react';
import { OsdOverlay, type SnapshotView } from '../osd/OsdOverlay';

type VideoStageProps = {
  snap: SnapshotView | null;
  osdOn: boolean;
};

/** MJPEG /cam/stream, фото вместо потока, реконнект 3 с. */
export function VideoStage({ snap, osdOn }: VideoStageProps) {
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (retry.current) window.clearTimeout(retry.current);
    };
  }, [photoUrl]);

  const start = () => {
    setPhotoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setError('');
    setLoading(true);
    setStreaming(true);
    setTick((n) => n + 1);
  };

  const stop = () => {
    setStreaming(false);
    setLoading(false);
    setError('');
  };

  const photo = async () => {
    setError('');
    try {
      const r = await fetch('/cam/photo', { credentials: 'include', cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      setStreaming(false);
      setPhotoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setError('фото недоступно');
    }
  };

  const led = async () => {
    try {
      await fetch('/cam/led/toggle', { method: 'POST', credentials: 'include' });
    } catch {
      setError('LED недоступен');
    }
  };

  return (
    <section className="video">
      <div className="video__stage">
        {streaming ? (
          <img
            key={tick}
            className="video__img"
            src={`/cam/stream?t=${tick}`}
            alt="стрим CAM"
            onLoad={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setError('стрим оборвался');
              if (retry.current) window.clearTimeout(retry.current);
              retry.current = window.setTimeout(() => {
                setError('');
                setLoading(true);
                setTick((n) => n + 1);
              }, 3000);
            }}
          />
        ) : photoUrl ? (
          <img className="video__img" src={photoUrl} alt="фото CAM" />
        ) : (
          <div className="video__idle">стрим выключен</div>
        )}
        {loading ? <div className="video__overlay">Загрузка</div> : null}
        {error ? <div className="video__overlay video__overlay--err">{error}</div> : null}
        <OsdOverlay snap={snap} on={osdOn} />
        <div className="video__cv-slot" aria-hidden="true" />
      </div>
      <div className="video__bar">
        <button type="button" className="btn" onClick={streaming ? stop : start}>
          {streaming ? 'Стоп стрим' : 'Старт стрим'}
        </button>
        <button type="button" className="btn" onClick={() => void photo()}>
          Фото
        </button>
        <button type="button" className="btn" onClick={() => void led()}>
          LED
        </button>
        <span className="video__url">/cam/stream</span>
      </div>
    </section>
  );
}
