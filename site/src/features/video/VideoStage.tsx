import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OsdOverlay, type SnapshotView } from '../osd/OsdOverlay';

type VideoStageProps = {
  snap: SnapshotView | null;
  osdOn: boolean;
  overlay?: ReactNode;
  baseOn?: boolean;
  desat?: boolean;
  webcam?: boolean;
  motionOsd?: string;
  onMedia?: (el: HTMLImageElement | HTMLVideoElement | null) => void;
  showStream?: boolean;
  showPhoto?: boolean;
  showLed?: boolean;
};

/** MJPEG /cam/stream, фото вместо потока, реконнект 3 с, вебка для CV. */
export function VideoStage({
  snap,
  osdOn,
  overlay,
  baseOn = true,
  desat = false,
  webcam = false,
  motionOsd,
  onMedia,
  showStream = true,
  showPhoto = true,
  showLed = true,
}: VideoStageProps) {
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useRef<number | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (retry.current) window.clearTimeout(retry.current);
    };
  }, [photoUrl]);

  useEffect(() => {
    if (!webcam) {
      const stream = videoRef.current?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach((t) => t.stop());
      onMedia?.(streaming ? imgRef.current : null);
      return;
    }
    let dead = false;
    void navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (dead || !videoRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        void videoRef.current.play();
        onMedia?.(videoRef.current);
      })
      .catch(() => setError('вебка недоступна'));
    return () => {
      dead = true;
    };
  }, [webcam, streaming, onMedia]);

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
    onMedia?.(null);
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

  const mediaClass = `video__img${desat ? ' video__img--desat' : ''}${baseOn ? '' : ' video__img--hide'}`;

  return (
    <section className="video">
      <div className="video__stage">
        {webcam ? (
          <video ref={videoRef} className={mediaClass} muted playsInline />
        ) : streaming ? (
          <img
            key={tick}
            ref={imgRef}
            className={mediaClass}
            src={`/cam/stream?t=${tick}`}
            alt="стрим CAM"
            crossOrigin="anonymous"
            onLoad={() => {
              setLoading(false);
              onMedia?.(imgRef.current);
            }}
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
          <img
            ref={imgRef}
            className={mediaClass}
            src={photoUrl}
            alt="фото CAM"
            onLoad={() => onMedia?.(imgRef.current)}
          />
        ) : (
          <div className="video__idle">стрим выключен</div>
        )}
        {loading ? <div className="video__overlay">Загрузка</div> : null}
        {error ? <div className="video__overlay video__overlay--err">{error}</div> : null}
        {overlay}
        <OsdOverlay snap={snap} on={osdOn} motion={motionOsd} />
      </div>
      <div className="video__bar">
        {showStream ? (
          <button type="button" className="btn" onClick={streaming ? stop : start}>
            {streaming ? 'Стоп стрим' : 'Старт стрим'}
          </button>
        ) : null}
        {showPhoto ? (
          <button type="button" className="btn" onClick={() => void photo()}>
            Фото
          </button>
        ) : null}
        {showLed ? (
          <button type="button" className="btn" onClick={() => void led()}>
            LED
          </button>
        ) : null}
        <span className="video__url">/cam/stream</span>
      </div>
    </section>
  );
}
