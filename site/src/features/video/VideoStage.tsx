import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OsdOverlay, type SnapshotView } from '../osd/OsdOverlay';

type VideoStageProps = {
  snap: SnapshotView | null;
  osdOn: boolean;
  overlay?: ReactNode;
  dock?: ReactNode;
  baseOn?: boolean;
  desat?: number;
  webcam?: boolean;
  motionOsd?: string;
  onMedia?: (el: HTMLImageElement | HTMLVideoElement | null) => void;
  showStream?: boolean;
  showPhoto?: boolean;
  showLed?: boolean;
  sticks?: ReactNode;
  /** Стики под сценой (когда оверлеем закрывают слишком много площади). */
  sticksBelow?: ReactNode;
  /** Ужать сцену, чтобы камера + стики влезли без вертикального скролла. */
  compact?: boolean;
  onStageBox?: (w: number, h: number) => void;
};

/** MJPEG /cam/stream, фото вместо потока, реконнект 3 с, вебка для CV. Стоп снимает src, чтобы оборвать MJPEG. dock — плитки CV под кадром. */
export function VideoStage({
  snap,
  osdOn,
  overlay,
  dock,
  baseOn = true,
  desat = 0,
  webcam = false,
  motionOsd,
  onMedia,
  showStream = true,
  showPhoto = true,
  showLed = true,
  sticks,
  sticksBelow,
  compact = false,
  onStageBox,
}: VideoStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !onStageBox) return;
    const push = () => onStageBox(el.clientWidth, el.clientHeight);
    push();
    const ro = new ResizeObserver(push);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onStageBox]);

  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useRef<number | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamWait, setWebcamWait] = useState(false);

  /** Снять src до размонтирования: иначе браузер держит MJPEG и Pi не видит отвал. */
  const dropStreamImg = () => {
    if (retry.current) {
      window.clearTimeout(retry.current);
      retry.current = null;
    }
    const img = imgRef.current;
    if (!img) return;
    img.removeAttribute('src');
    img.src = '';
  };

  useEffect(() => {
    return () => {
      dropStreamImg();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      if (retry.current) window.clearTimeout(retry.current);
    };
  }, [photoUrl]);

  useEffect(() => {
    if (streaming && !webcam) return;
    dropStreamImg();
  }, [streaming, webcam]);

  useEffect(() => {
    if (!webcam) {
      setWebcamWait(false);
      setWebcamStream((prev) => {
        prev?.getTracks().forEach((t) => t.stop());
        return null;
      });
      onMedia?.(streaming ? imgRef.current : null);
      return;
    }
    let dead = false;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setWebcamWait(false);
      setError('камера браузера недоступна: нужен localhost или HTTPS. Это камера ноутбука или телефона, не USB на Pi');
      return;
    }
    setWebcamWait(true);
    void navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (dead) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        setWebcamWait(false);
        setError('');
        setWebcamStream(stream);
      })
      .catch(() => {
        if (!dead) {
          setWebcamWait(false);
          setError('камера браузера недоступна: разрешите доступ или проверьте, что камера есть на этом устройстве');
        }
      });
    return () => {
      dead = true;
    };
  }, [webcam, streaming, onMedia]);

  useEffect(() => {
    const video = videoRef.current;
    if (!webcamStream || !video) return;
    video.srcObject = webcamStream;
    void video.play();
    onMedia?.(video);
    return () => {
      video.srcObject = null;
    };
  }, [webcamStream, onMedia]);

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
    dropStreamImg();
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
      const r = await fetch('/cam/led/toggle', { method: 'POST', credentials: 'include' });
      if (!r.ok) throw new Error(String(r.status));
    } catch {
      setError('LED недоступен');
    }
  };

  const gray = Math.min(1, Math.max(0, desat));
  const mediaClass = `video__img${baseOn ? '' : ' video__img--hide'}`;

  return (
    <section className={`video${compact ? ' video--compact' : ''}`}>
      <div
        ref={stageRef}
        className={`video__stage${compact ? ' video__stage--compact' : ''}`}
        style={{ ['--cv-gray' as string]: String(gray) }}
      >
        {webcam && webcamStream ? (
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
        {webcam && webcamWait && !webcamStream ? (
          <div className="video__overlay">запрашиваем камеру этого устройства…</div>
        ) : null}
        {error ? <div className="video__overlay video__overlay--err">{error}</div> : null}
        {overlay}
        <OsdOverlay snap={snap} on={osdOn} motion={motionOsd} mini={compact} />
        {sticks}
      </div>
      {sticksBelow ? <div className="pult__sticks-below">{sticksBelow}</div> : null}
      {dock}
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
