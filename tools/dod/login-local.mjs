/** Локальный DoD: trusted loopback, POST /api/login без пароля. */

export async function loginLocal(base) {
  const res = await fetch(`${base}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(`login ${JSON.stringify(json)}`);
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookie = raw.map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('нет cookie сессии');
  return cookie;
}
