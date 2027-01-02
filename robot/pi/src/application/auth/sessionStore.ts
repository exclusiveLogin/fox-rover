/**
 * Сессии пульта в RAM. Cookie `fox_sid`.
 */

import { randomBytes } from 'node:crypto';

export type SessionStore = {
  create: () => string;
  has: (id: string | undefined) => boolean;
  drop: (id: string | undefined) => void;
};

export function createSessionStore(): SessionStore {
  const ids = new Set<string>();
  return {
    create: () => {
      const id = randomBytes(16).toString('hex');
      ids.add(id);
      return id;
    },
    has: (id) => Boolean(id && ids.has(id)),
    drop: (id) => {
      if (id) ids.delete(id);
    },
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
