/** Сессия пульта: cookie ставит Pi, сайт только спрашивает /api/session. */

export type SessionInfo = {
  ok: boolean;
  trusted: boolean;
  authenticated: boolean;
};

export async function fetchSession(): Promise<SessionInfo> {
  const r = await fetch('/api/session', { credentials: 'include', cache: 'no-store' });
  if (!r.ok) return { ok: false, trusted: false, authenticated: false };
  return (await r.json()) as SessionInfo;
}

export async function login(body: { user?: string; password?: string }): Promise<boolean> {
  const r = await fetch('/api/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.ok;
}
