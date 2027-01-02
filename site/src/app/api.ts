/** HTTP пульта: cookie сессии, без похода на IP плат. */

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const data = (await r.json()) as T;
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return data;
}

export function apiPost(path: string, body?: unknown): Promise<unknown> {
  return apiJson(path, {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
