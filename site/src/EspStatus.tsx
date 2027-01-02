import { useCallback, useEffect, useRef, useState } from 'react';
import { UtilChart } from './features/ota/UtilChart';

type Attempt = {
  status: 'running' | 'updating' | 'ok' | 'failed';
  from_version: string | null;
  to_version: string | null;
  from_partition: string | null;
  started_at: string | null;
  finished_at: string | null;
  force?: boolean;
  error?: string | null;
  progress?: { read: number | null; total: number | null; percent: number | null; phase: number | null } | null;
};

type EspState = {
  online: boolean;
  ip: string | null;
  version: string | null;
  latest_version: string | null;
  up_to_date: boolean | null;
  must_upd: boolean;
  partition: string | null;
  idf: string | null;
  ota_url: string | null;
  last_seen: string | null;
  checked_at: string | null;
  desc?: string | null;
  role?: string | null;
  hostname?: string | null;
  rssi?: number | null;
  heap_kb?: number | null;
  led?: boolean | null;
  stream_clients?: number | null;
  firmware: { available: boolean; version: string | null; size: number | null };
  attempt: Attempt | null;
  util?: { t: number; heap_kb: number | null; rssi: number | null }[];
  log?: { at: string; text: string }[];
};

const POLL_MS = 10_000;
const POLL_FAST_MS = 1_000;

/** "2027-01-01T18:45:52+0400" → "01.01 18:45" */
function shortTime(iso: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[3]}.${m[2]} ${m[4]}:${m[5]}` : iso;
}

const ATTEMPT_LABEL: Record<Attempt['status'], { text: string; cls: string }> = {
  running: { text: 'скачивание', cls: 'esp__attempt--run' },
  updating: { text: 'обновление', cls: 'esp__attempt--run' },
  ok: { text: 'успешно', cls: 'esp__attempt--ok' },
  failed: { text: 'ошибка', cls: 'esp__attempt--fail' },
};

function kb(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  return `${Math.round(bytes / 1024)} КБ`;
}

function dash(v: string | number | boolean | null | undefined, suffix = ''): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'да' : 'нет';
  return `${v}${suffix}`;
}

export default function EspStatus({ id, name, chip }: { id: string; name: string; chip?: string | null }) {
  const api = `/api/device/${id}`;
  const [state, setState] = useState<EspState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<null | 'update' | 'force' | 'check'>(null);
  const [error, setError] = useState<string | null>(null);
  const fastRef = useRef(false);
  const menuRef = useRef<HTMLDetailsElement | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(api, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as EspState;
      fastRef.current =
        data.attempt?.status === 'running' || data.attempt?.status === 'updating';
      setState(data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      await load();
      if (!alive) return;
      // во время обновления опрашиваем чаще, чтобы видеть прогресс
      window.setTimeout(tick, fastRef.current ? POLL_FAST_MS : POLL_MS);
    };
    tick();
    return () => {
      alive = false;
    };
  }, [load]);

  const act = async (kind: 'update' | 'force' | 'check') => {
    if (menuRef.current) menuRef.current.open = false;
    setBusy(kind);
    setError(null);
    try {
      const url =
        kind === 'check' ? `${api}/check` : kind === 'force' ? `${api}/update?force=1` : `${api}/update`;
      const r = await fetch(url, { method: 'POST' });
      const data = (await r.json()) as Partial<EspState> & { error?: string };
      if (!r.ok) {
        setError(data.error ?? `ошибка ${r.status}`);
      } else {
        if (kind !== 'check') fastRef.current = true;
        setState((prev) => (prev ? { ...prev, ...data } : (data as EspState)));
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'сеть недоступна');
    } finally {
      setBusy(null);
    }
  };

  const online = state?.online ?? false;
  const firmwareOk = state?.firmware?.available ?? false;
  const mustUpd = state?.must_upd ?? false;
  const attempt = state?.attempt ?? null;
  const running = attempt?.status === 'running' || attempt?.status === 'updating';

  let label = 'нет данных';
  let labelClass = 'esp__label';
  if (failed) {
    label = 'статус недоступен';
  } else if (state) {
    if (!online) label = 'не в сети';
    else if (state.up_to_date) {
      label = 'актуальная';
      labelClass += ' esp__label--ok';
    } else if (mustUpd) {
      label = 'есть обновление';
      labelClass += ' esp__label--warn';
    } else label = 'версия неизвестна';
  }

  return (
    <section className="esp" aria-label={`Статус ${name}`}>
      <div className="esp__row">
        <div className="esp__main">
          <span className={`esp__dot${online ? ' esp__dot--on' : ''}`} aria-hidden="true" />
          <span className="esp__name">{name}</span>
          <span className="esp__state">{state ? (online ? 'онлайн' : 'офлайн') : 'опрос…'}</span>
        </div>

        <dl className="esp__meta">
          <div>
            <dt>прошивка</dt>
            <dd>{state?.version ?? '—'}</dd>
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

        <div className="esp__actions">
          {mustUpd && (
            <button
              type="button"
              className="esp__btn esp__btn--update"
              disabled={busy !== null || running || !firmwareOk || !online}
              onClick={() => act('update')}
              title={
                !firmwareOk
                  ? 'нет образа прошивки в firmware/dist'
                  : !online
                    ? 'устройство не в сети'
                    : 'запустить OTA'
              }
            >
              Обновить {state?.version ?? '?'} → {state?.latest_version ?? '?'}
            </button>
          )}

          <details className="esp__menu" ref={menuRef}>
            <summary className={labelClass}>
              {label}
              <span className="esp__caret" aria-hidden="true">
                ▾
              </span>
            </summary>
            <div className="esp__menu-body">
              <button type="button" disabled={busy !== null} onClick={() => act('check')}>
                {busy === 'check' ? 'проверяю…' : 'Проверить прошивку'}
              </button>
              <button
                type="button"
                disabled={busy !== null || running || !firmwareOk || !online}
                onClick={() => act('force')}
                title={!firmwareOk ? 'нет образа прошивки' : 'перепрошить тем же образом'}
              >
                {busy === 'force' ? 'запускаю…' : 'Обновить принудительно'}
              </button>
              {!firmwareOk && (
                <p className="esp__hint">нет образа в firmware/dist/{chip ?? id}</p>
              )}
            </div>
          </details>
        </div>
      </div>

      {state?.desc ? <p className="esp__desc">{state.desc}</p> : null}

      <dl className="esp__meta esp__meta--wide">
        <div>
          <dt>роль</dt>
          <dd>{state?.role ?? '—'}</dd>
        </div>
        <div>
          <dt>hostname</dt>
          <dd>{state?.hostname ?? '—'}</dd>
        </div>
        <div>
          <dt>IDF</dt>
          <dd>{state?.idf ?? '—'}</dd>
        </div>
        <div>
          <dt>образ</dt>
          <dd>{kb(state?.firmware?.size)}</dd>
        </div>
        <div>
          <dt>RSSI</dt>
          <dd>{dash(state?.rssi, ' дБм')}</dd>
        </div>
        {id === 'rover' ? (
          <div>
            <dt>heap</dt>
            <dd>{dash(state?.heap_kb, ' КБ')}</dd>
          </div>
        ) : (
          <>
            <div>
              <dt>LED</dt>
              <dd>{dash(state?.led)}</dd>
            </div>
            <div>
              <dt>клиенты стрима</dt>
              <dd>{dash(state?.stream_clients)}</dd>
            </div>
          </>
        )}
        <div>
          <dt>видели</dt>
          <dd>{shortTime(state?.last_seen ?? null)}</dd>
        </div>
      </dl>

      <div className="esp__charts">
        {id === 'rover' ? (
          <UtilChart samples={state?.util ?? []} pick={(s) => s.heap_kb} label="heap КБ" />
        ) : null}
        <UtilChart samples={state?.util ?? []} pick={(s) => s.rssi} label="RSSI дБм" />
      </div>

      {state?.log?.length ? (
        <ul className="esp__log">
          {[...state.log].reverse().map((row) => (
            <li key={`${row.at}-${row.text}`}>
              {shortTime(row.at)} · {row.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="esp__hint">лог пуст</p>
      )}

      <div className="esp__foot">
        <span className="esp__checked">проверено {shortTime(state?.checked_at ?? null)}</span>
        <span className="esp__checked">сверка раз в 10 мин</span>
        {attempt && (
          <span className={`esp__attempt ${ATTEMPT_LABEL[attempt.status].cls}`}>
            обновление {shortTime(attempt.started_at)}: {attempt.from_version ?? '?'} → {attempt.to_version ?? '?'}
            {' · '}
            {ATTEMPT_LABEL[attempt.status].text}
            {attempt.status === 'ok' && attempt.finished_at ? ` (${shortTime(attempt.finished_at)})` : ''}
            {attempt.status === 'failed' && attempt.error ? ` — ${attempt.error}` : ''}
          </span>
        )}
        {running && attempt && (
          <span className="esp__progress">
            <span className="esp__bar" aria-hidden="true">
              <span
                className="esp__bar-fill"
                style={{ width: `${Math.max(0, Math.min(100, attempt.progress?.percent ?? 0))}%` }}
              />
            </span>
            <span className="esp__progress-text">
              {attempt.status === 'updating' || (attempt.progress?.percent ?? 0) >= 100
                ? 'перезагрузка…'
                : `${attempt.progress?.percent ?? 0}% · ${kb(attempt.progress?.read)} / ${kb(attempt.progress?.total)}`}
            </span>
          </span>
        )}
        {error && <span className="esp__err">{error}</span>}
      </div>
    </section>
  );
}
