/**
 * Discovery ESP32-S3: DHCP-лиз AP по hostname, иначе FOX_S3_CMD_HOST.
 * На хосте файла лизов нет — тогда только override.
 */

import { existsSync, readFileSync } from 'node:fs';

export const DEFAULT_LEASES_PATH = '/var/lib/NetworkManager/dnsmasq-uap0.leases';

export type DhcpLease = {
  mac: string;
  ip: string;
  hostname: string;
};

export function parseLeases(text: string): DhcpLease[] {
  const out: DhcpLease[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const p = raw.trim().split(/\s+/);
    if (p.length < 4) continue;
    out.push({ mac: p[1].toLowerCase(), ip: p[2], hostname: p[3] });
  }
  return out;
}

export function readLeasesFile(path: string): DhcpLease[] {
  if (!existsSync(path)) return [];
  try {
    return parseLeases(readFileSync(path, 'utf8'));
  } catch {
    return [];
  }
}

export function resolveS3Host(opts: {
  hostname: string;
  cmdHost: string;
  leasesPath?: string;
}): string | null {
  if (opts.cmdHost) return opts.cmdHost;
  const leases = readLeasesFile(opts.leasesPath ?? DEFAULT_LEASES_PATH);
  const hit = leases.find((l) => l.hostname === opts.hostname);
  return hit?.ip ?? null;
}
