/**
 * IP клиента и проверка trusted-сети (ADR 0014).
 * nginx передаёт X-Forwarded-For; без прокси берём socket.
 */

import { networkInterfaces } from 'node:os';
import type { IncomingMessage } from 'node:http';

export function normalizeIp(raw: string): string {
  const ip = raw.trim().replace(/^::ffff:/, '');
  if (ip === '::1') return '127.0.0.1';
  return ip;
}

export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0];
  if (first) return normalizeIp(first);
  return normalizeIp(req.socket.remoteAddress ?? '');
}

function ipv4ToInt(ip: string): number | null {
  const p = ip.split('.').map((x) => Number.parseInt(x, 10));
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number.parseInt(bitsRaw ?? '32', 10);
  const a = ipv4ToInt(normalizeIp(ip));
  const b = ipv4ToInt(normalizeIp(base ?? ''));
  if (a === null || b === null || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

export function localHostIps(): Set<string> {
  const out = new Set<string>(['127.0.0.1']);
  for (const list of Object.values(networkInterfaces())) {
    for (const item of list ?? []) {
      // Node 18+: family строка 'IPv4'; на старых сборках встречалось число 4.
      if (String(item.family) === 'IPv4' || String(item.family) === '4') out.add(item.address);
    }
  }
  return out;
}

export function isTrustedIp(
  ip: string,
  opts: { trustCidr: string; trustLocal: boolean; localIps?: Set<string> },
): boolean {
  const n = normalizeIp(ip);
  if (opts.trustLocal && (n === '127.0.0.1' || (opts.localIps ?? localHostIps()).has(n))) {
    return true;
  }
  return ipInCidr(n, opts.trustCidr);
}
