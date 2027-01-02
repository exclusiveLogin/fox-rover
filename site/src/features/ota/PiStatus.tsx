import { useCallback, useEffect, useRef, useState } from 'react';
import { UtilChart } from './UtilChart';

type Attempt = {
  status: 'ok' | 'failed';
  from_version: string | null;
  to_version: string | null;
  started_at: string | null;
  finished_at: string | null;
  error?: string | null;
};

type PiState = {
  online: boolean;
  brain_online: boolean;
  ip: string | null;
  version: string | null;
  latest_version: string | null;
  up_to_date: boolean | null;
  must_upd: boolean;
  branch: string | null;
  commit: string | null;
  subject: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  dirty: boolean;
  dirty_files: number | null;
  git_error: string | null;
  checked_at: string | null;
  desc: string | null;
  role: string | null;
  host: {
    cpu_pct: number | null;
    mem_pct: number | null;
    disk_pct: number | null;
    temp_c: number | null;
    load1: number | null;
  } | null;
  brain: {
    online: boolean;
    uptime_s: number | null;
    heap_kb: number | null;
    state: string | null;
  } | null;
  attempt: Attempt | null;
  util: { t: number; cpu_pct: number | null; mem_pct: number | null; heap_kb: number | null }[];
  log: { at: string; text: string }[];
};

const POLL_MS = 8_000;

function shortTime(iso: string | null): string {
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[3]}.${m[2]} ${m[4]}:${m[5]}` : iso;
}

function dash(v: string | number | null | undefined, suffix = ''): string {
  if (v === null || v === undefined || v === '') return '—';
  return `${v}${suffix}`;
}

/** Виджет Pi: Git HEAD vs upstream, метрики хоста, лог. */
export function PiStatus() {
  const api = '/api/device/pi';
  const [state, setState] = useState<PiState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<null | 'update' | 'check'>(null);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDetailsElement | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(api, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      setState((await r.json()) as PiState);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      await load();
      if (!alive) return;
      window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
    };
  }, [load]);

  const act = async (kind: 'update' | 'check') => {
    if (menuRef.current) menuRef.current.open = false;
    setBusy(kind);
    setError(null);
    try {
      const r = await fetch(`${api}/${kind}`, { method: 'POST' });
      const data = (await r.json()) as Partial<PiState> & { error?: string };
      if (!r.ok) setError(data.error ?? `ошибка ${r.status}`);
      else setState((prev) => (prev ? { ...prev, ...data } : (data as PiState)));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'сеть недоступна');
    } finally {
      setBusy(null);
    }
  };

  const mustUpd = state?.must_upd ?? false;
  let label = 'нет данных';
  let labelClass = 'esp__label';
  if (failed) label = 'статус недоступен';
  else if (state) {
    if (state.git_error) label = 'git ошибка';
    else if (state.up_to_date) {
      label = 'актуальная';
      labelClass += ' esp__label--ok';
    } else if (mustUpd) {
      label = 'есть обновление';
      labelClass += ' esp__label--warn';
    } else label = 'версия неизвестна';
  }

  const host = state?.host;
  const brain = state?.brain;

  return (
    <section className="esp" aria-label="Статус Raspberry Pi">
      <div className="esp__row">
        <div className="esp__main">
          <span className={`esp__dot${state?.online ? ' esp__dot--on' : ''}`} aria-hidden="true" />
          <span className="esp__name">Raspberry Pi 3B+ · голова</span>
          <span className="esp__state">
            {state ? (brain?.online ? 'мозг онлайн' : 'мозг молчит') : 'опрос…'}
          </span>
        </div>

        <dl className="esp__meta">
          <div>
            <dt>HEAD</dt>
            <dd>{state?.version ?? '—'}</dd>
          </div>
          <div>
            <dt>upstream</dt>
            <dd>{state?.latest_version ?? '—'}</dd>
          </div>
          <div>
            <dt>ветка</dt>
            <dd>{state?.branch ?? '—'}</dd>
          </div>
        </dl>

        <div className="esp__actions">
          {mustUpd && (
            <button
              type="button"
              className="esp__btn esp__btn--update"
              disabled={busy !== null || Boolean(state?.dirty)}
              onClick={() => void act('update')}
              title={state?.dirty ? 'грязное дерево, pull нельзя' : 'git pull --ff-only'}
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
              <button type="button" disabled={busy !== null} onClick={() => void act('check')}>
                {busy === 'check' ? 'fetch…' : 'Проверить Git'}
              </button>
              <button
                type="button"
                disabled={busy !== null || Boolean(state?.dirty) || !mustUpd}
                onClick={() => void act('update')}
              >
                {busy === 'update' ? 'pull…' : 'git pull --ff-only'}
              </button>
              {state?.dirty ? <p className="esp__hint">дерево грязное: {state.dirty_files} файл.</p> : null}
            </div>
          </details>
        </div>
      </div>

      <p className="esp__desc">{state?.desc ?? 'Raspberry Pi 3B+: мозг, сайт, Git.'}</p>

      <dl className="esp__meta esp__meta--wide">
        <div>
          <dt>роль</dt>
          <dd>{state?.role ?? 'голова'}</dd>
        </div>
        <div>
          <dt>коммит</dt>
          <dd>{state?.subject ?? '—'}</dd>
        </div>
        <div>
          <dt>ahead / behind</dt>
          <dd>
            {dash(state?.ahead)} / {dash(state?.behind)}
          </dd>
        </div>
        <div>
          <dt>FSM</dt>
          <dd>{brain?.state ?? '—'}</dd>
        </div>
        <div>
          <dt>uptime мозга</dt>
          <dd>{brain?.uptime_s != null ? `${brain.uptime_s} с` : '—'}</dd>
        </div>
        <div>
          <dt>heap мозга</dt>
          <dd>{brain?.heap_kb != null ? `${brain.heap_kb} КБ` : '—'}</dd>
        </div>
        <div>
          <dt>CPU</dt>
          <dd>{host?.cpu_pct != null ? `${host.cpu_pct}%` : '—'}</dd>
        </div>
        <div>
          <dt>RAM</dt>
          <dd>{host?.mem_pct != null ? `${host.mem_pct}%` : '—'}</dd>
        </div>
        <div>
          <dt>диск</dt>
          <dd>{host?.disk_pct != null ? `${host.disk_pct}%` : '—'}</dd>
        </div>
        <div>
          <dt>t°</dt>
          <dd>{host?.temp_c != null ? `${host.temp_c} °C` : '—'}</dd>
        </div>
      </dl>

      <div className="esp__charts">
        <UtilChart samples={state?.util ?? []} pick={(s) => s.cpu_pct} label="CPU %" max={100} />
        <UtilChart samples={state?.util ?? []} pick={(s) => s.mem_pct} label="RAM %" max={100} />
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
        <span className="esp__checked">fetch раз в 10 мин</span>
        {state?.attempt ? (
          <span className={`esp__attempt ${state.attempt.status === 'ok' ? 'esp__attempt--ok' : 'esp__attempt--fail'}`}>
            pull {shortTime(state.attempt.started_at)}: {state.attempt.from_version ?? '?'} →{' '}
            {state.attempt.to_version ?? '?'} · {state.attempt.status === 'ok' ? 'успешно' : 'ошибка'}
            {state.attempt.error ? ` — ${state.attempt.error}` : ''}
          </span>
        ) : null}
        {state?.git_error ? <span className="esp__err">{state.git_error}</span> : null}
        {error ? <span className="esp__err">{error}</span> : null}
      </div>
    </section>
  );
}
