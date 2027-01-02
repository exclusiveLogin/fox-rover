import { useEffect, useState } from 'react';

export type ControlState = {
  mode: 'control' | 'view';
  users: number;
  rank: string | null;
  ownerRank: string | null;
  canTake: boolean;
  loaded: boolean;
};

let state: ControlState = {
  mode: 'view',
  users: 0,
  rank: null,
  ownerRank: null,
  canTake: false,
  loaded: false,
};

const subs = new Set<() => void>();
let timer: number | null = null;

async function refresh(): Promise<void> {
  try {
    const r = await fetch('/api/control', { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as {
      mode?: string;
      users?: number;
      rank?: string | null;
      owner_rank?: string | null;
      can_take?: boolean;
    };
    state = {
      mode: j.mode === 'control' ? 'control' : 'view',
      users: Number(j.users ?? 0),
      rank: j.rank ?? null,
      ownerRank: j.owner_rank ?? null,
      canTake: Boolean(j.can_take),
      loaded: true,
    };
  } catch {
    state = { ...state, loaded: true };
  }
  for (const f of subs) f();
}

function startPolling(): void {
  if (timer !== null) return;
  void refresh();
  timer = window.setInterval(() => void refresh(), 2000);
}

/** Состояние владения управлением: кто ты (control/view) и можно ли перехватить. */
export function useControl(): ControlState {
  const [, force] = useState(0);
  useEffect(() => {
    startPolling();
    const fn = () => force((n) => n + 1);
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  }, []);
  return state;
}

/** Перехват кнопкой (равный ранг) — Pi решает, пустить или нет. */
export async function takeControl(): Promise<void> {
  await fetch('/api/control/take', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
  await refresh();
}
