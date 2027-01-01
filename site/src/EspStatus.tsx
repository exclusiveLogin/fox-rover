import { useEffect, useState } from 'react';

type EspState = {
  online: boolean;
  ip: string | null;
  version: string | null;
  latest_version: string | null;
  up_to_date: boolean | null;
  partition: string | null;
  idf: string | null;
  ota_url: string | null;
  last_seen: string | null;
};

const POLL_MS = 10_000;

export default function EspStatus() {
  const [state, setState] = useState<EspState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/api/esp', { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const data = (await r.json()) as EspState;
        if (alive) {
          setState(data);
          setFailed(false);
        }
      } catch {
        if (alive) setFailed(true);
      }
    };
    load();
    const id = window.setInterval(load, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const online = state?.online ?? false;
  const version = state?.version ?? null;
  const latest = state?.latest_version ?? null;
  const upToDate = state?.up_to_date ?? null;

  let badge = 'нет данных';
  let badgeClass = 'esp__badge';
  if (failed) {
    badge = 'статус недоступен';
  } else if (state) {
    if (!online) {
      badge = 'не в сети';
    } else if (upToDate === true) {
      badge = 'актуальная';
      badgeClass += ' esp__badge--ok';
    } else if (upToDate === false) {
      badge = `есть обновление → ${latest ?? '?'}`;
      badgeClass += ' esp__badge--warn';
    } else {
      badge = latest ? `сверяем с ${latest}` : 'версия неизвестна';
    }
  }

  return (
    <section className="esp" aria-label="Статус ESP32-S3">
      <div className="esp__main">
        <span className={`esp__dot${online ? ' esp__dot--on' : ''}`} aria-hidden="true" />
        <span className="esp__name">ESP32-S3</span>
        <span className="esp__state">{state ? (online ? 'онлайн' : 'офлайн') : 'опрос…'}</span>
      </div>

      <dl className="esp__meta">
        <div>
          <dt>прошивка</dt>
          <dd>{version ?? '—'}</dd>
        </div>
        <div>
          <dt>слот</dt>
          <dd>{state?.partition ?? '—'}</dd>
        </div>
        <div>
          <dt>адрес</dt>
          <dd>{state?.ip ?? '—'}</dd>
        </div>
      </dl>

      <span className={badgeClass}>{badge}</span>
    </section>
  );
}
