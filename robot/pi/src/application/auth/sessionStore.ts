/**
 * Сессии пульта в RAM. Cookie `fox_sid`.
 * Ранг: auto-login по trusted-IP → user, вход по паролю → admin.
 * Владелец управления — старший по рангу; при равенстве — кто раньше/кто перехватил.
 */

import { randomBytes } from 'node:crypto';

export type Rank = 'user' | 'admin';

const RANK_VALUE: Record<Rank, number> = { user: 1, admin: 2 };

type Row = { rank: Rank; createdAt: number; priority: number };

export type SessionOwner = { id: string; rank: Rank };

export type SessionStore = {
  create: (rank?: Rank) => string;
  has: (id: string | undefined) => boolean;
  rank: (id: string | undefined) => Rank | undefined;
  drop: (id: string | undefined) => void;
  /** Сколько живых сессий. */
  count: () => number;
  /** Кто сейчас владеет управлением. */
  control: () => SessionOwner | null;
  /** Перехват кнопкой в рамках своего ранга (равный/старший). */
  take: (id: string | undefined) => boolean;
  /** Для отладки/тестов: все сессии. */
  list: () => { id: string; rank: Rank; createdAt: number; priority: number }[];
};

export function createSessionStore(): SessionStore {
  const rows = new Map<string, Row>();
  let seq = 0;

  const pick = (): SessionOwner | null => {
    let best: { id: string; row: Row } | null = null;
    for (const [id, row] of rows) {
      if (!best) {
        best = { id, row };
        continue;
      }
      const better =
        RANK_VALUE[row.rank] > RANK_VALUE[best.row.rank] ||
        (RANK_VALUE[row.rank] === RANK_VALUE[best.row.rank] &&
          (row.priority > best.row.priority ||
            (row.priority === best.row.priority && row.createdAt < best.row.createdAt)));
      if (better) best = { id, row };
    }
    return best ? { id: best.id, rank: best.row.rank } : null;
  };

  return {
    create: (rank: Rank = 'user') => {
      const id = randomBytes(16).toString('hex');
      rows.set(id, { rank, createdAt: seq++, priority: 0 });
      return id;
    },
    has: (id) => Boolean(id && rows.has(id)),
    rank: (id) => (id ? rows.get(id)?.rank : undefined),
    drop: (id) => {
      if (id) rows.delete(id);
    },
    count: () => rows.size,
    control: pick,
    take: (id) => {
      const row = id ? rows.get(id) : undefined;
      const cur = pick();
      if (!row || !cur) return false;
      if (RANK_VALUE[row.rank] < RANK_VALUE[cur.rank]) return false;
      row.priority = Math.max(0, ...Array.from(rows.values(), (r) => r.priority)) + 1;
      return true;
    },
    list: () =>
      Array.from(rows, ([id, r]) => ({ id, rank: r.rank, createdAt: r.createdAt, priority: r.priority })),
  };
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return undefined;
}

export const SESSION_COOKIE = 'fox_sid';
