import { useEffect, useState } from 'react';

/** Keepalive до мозга Pi: опрос GET /health раз в 5 с, точка-статус в шапке. */
const POLL_MS = 5000;

type KaState = {
  ok: boolean | null;
  rtt: number | null;
  since: number | null;
  fails: number;
};

export function PiKeepalive() {
  const [st, setSt] = useState<KaState>({ ok: null, rtt: null, since: null, fails: 0 });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const t0 = performance.now();
      try {
        const r = await fetch('/health', { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as { ok?: boolean };
        if (!j?.ok) throw new Error('not ok');
        if (!alive) return;
        setSt({ ok: true, rtt: Math.round(performance.now() - t0), since: Date.now(), fails: 0 });
      } catch {
        if (!alive) return;
        setSt((p) => ({ ...p, ok: false, fails: p.fails + 1 }));
      }
    };
    void tick();
    const poll = window.setInterval(() => void tick(), POLL_MS);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, []);

  const age = st.since === null ? null : Math.max(0, Math.round((now - st.since) / 1000));
  const cls = st.ok === null ? 'wait' : st.ok ? 'ok' : 'down';
  const text =
    st.ok === null
      ? 'Pi …'
      : st.ok
        ? `Pi ${st.rtt} мс`
        : st.fails > 0 && age !== null
          ? `Pi нет ответа ${age} с`
          : 'Pi нет ответа';
  const title =
    st.ok === true
      ? `keepalive с Pi: /health ответил за ${st.rtt} мс (проверено ${age} с назад)`
      : st.since !== null
        ? `Pi не отвечает: последний ответ ${age} с назад, ошибок подряд ${st.fails}`
        : 'Pi: ждём первый ответ /health';

  return (
    <span className={`pi-ka pi-ka--${cls}`} title={title} aria-live="polite" data-pi-ka={cls}>
      <i className="pi-ka__dot" aria-hidden="true" />
      {text}
    </span>
  );
}
