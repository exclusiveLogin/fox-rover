/**
 * Конфиг Pi: defaults ← robot/pi/.env ← process.env.
 * Секреты в git не кладём. Образец — .env.example.
 */

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type PiConfig = {
  httpHost: string;
  httpPort: number;
  uiUser: string;
  uiPassword: string;
  trustCidr: string;
  trustLocal: boolean;
  udpCmdPort: number;
  udpTelemPort: number;
  s3Hostname: string;
  s3CmdHost: string;
  camHostname: string;
  camHttpPort: number;
  camStreamPort: number;
  camOtaUrl: string;
  camCmdHost: string;
  i2cBus: number;
  i2cFake: boolean;
  pcaAddr: number;
  lidarFake: boolean;
  lidar360Path: string;
  lidar360Baud: number;
  lidar360Reverse: boolean;
  lidarLinearPath: string;
  lidarLinearBaud: number;
  lidarLinearDefault: boolean;
};

const DEFAULTS: PiConfig = {
  httpHost: '0.0.0.0',
  httpPort: 8100,
  uiUser: 'admin',
  uiPassword: 'admin',
  trustCidr: '100.64.0.0/10',
  trustLocal: true,
  udpCmdPort: 42001,
  udpTelemPort: 42002,
  s3Hostname: 'fox-s3',
  s3CmdHost: '',
  camHostname: 'fox-cam',
  camHttpPort: 80,
  camStreamPort: 81,
  camOtaUrl: 'http://10.42.0.1:8080/firmware/esp32cam/fox_rover_cam-ota.bin',
  camCmdHost: '',
  i2cBus: 1,
  i2cFake: false,
  pcaAddr: 0x40,
  lidarFake: false,
  lidar360Path: '/dev/ttyACM0',
  lidar360Baud: 115200,
  lidar360Reverse: true,
  lidarLinearPath: '',
  lidarLinearBaud: 115200,
  lidarLinearDefault: false,
};

/** Корень пакета robot/pi (рядом с .env.example). */
export function piPackageRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
}

function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function pick(map: Record<string, string | undefined>, key: string): string | undefined {
  const v = map[key];
  return v === undefined || v === '' ? undefined : v;
}

function asInt(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

function asBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === '1' || value.toLowerCase() === 'true';
}

export function loadEnv(options?: { envPath?: string; env?: NodeJS.ProcessEnv }): PiConfig {
  const file = parseEnvFile(options?.envPath ?? resolve(piPackageRoot(), '.env'));
  const env = options?.env ?? process.env;
  const merged: Record<string, string | undefined> = { ...file, ...env };

  return {
    httpHost: pick(merged, 'FOX_PI_HTTP_HOST') ?? DEFAULTS.httpHost,
    httpPort: asInt(pick(merged, 'FOX_PI_HTTP_PORT'), DEFAULTS.httpPort),
    uiUser: pick(merged, 'FOX_UI_USER') ?? DEFAULTS.uiUser,
    uiPassword: pick(merged, 'FOX_UI_PASSWORD') ?? DEFAULTS.uiPassword,
    trustCidr: pick(merged, 'FOX_UI_TRUST_CIDR') ?? DEFAULTS.trustCidr,
    trustLocal: asBool(pick(merged, 'FOX_UI_TRUST_LOCAL'), DEFAULTS.trustLocal),
    udpCmdPort: asInt(pick(merged, 'FOX_UDP_CMD_PORT'), DEFAULTS.udpCmdPort),
    udpTelemPort: asInt(pick(merged, 'FOX_UDP_TELEM_PORT'), DEFAULTS.udpTelemPort),
    s3Hostname: pick(merged, 'FOX_S3_HOSTNAME') ?? DEFAULTS.s3Hostname,
    s3CmdHost: pick(merged, 'FOX_S3_CMD_HOST') ?? DEFAULTS.s3CmdHost,
    camHostname: pick(merged, 'FOX_CAM_HOSTNAME') ?? DEFAULTS.camHostname,
    camHttpPort: asInt(pick(merged, 'FOX_CAM_HTTP_PORT'), DEFAULTS.camHttpPort),
    camStreamPort: asInt(pick(merged, 'FOX_CAM_STREAM_PORT'), DEFAULTS.camStreamPort),
    camOtaUrl: pick(merged, 'FOX_CAM_OTA_URL') ?? DEFAULTS.camOtaUrl,
    camCmdHost: pick(merged, 'FOX_CAM_HOST') ?? DEFAULTS.camCmdHost,
    i2cBus: asInt(pick(merged, 'FOX_I2C_BUS'), DEFAULTS.i2cBus),
    i2cFake: asBool(pick(merged, 'FOX_I2C_FAKE'), DEFAULTS.i2cFake),
    pcaAddr: asInt(pick(merged, 'FOX_PCA_ADDR'), DEFAULTS.pcaAddr),
    lidarFake: asBool(pick(merged, 'FOX_LIDAR_FAKE'), DEFAULTS.lidarFake),
    lidar360Path: pick(merged, 'FOX_LIDAR_360') ?? DEFAULTS.lidar360Path,
    lidar360Baud: asInt(pick(merged, 'FOX_LIDAR_360_BAUD'), DEFAULTS.lidar360Baud),
    lidar360Reverse: asBool(pick(merged, 'FOX_LIDAR_360_REVERSE'), DEFAULTS.lidar360Reverse),
    lidarLinearPath: pick(merged, 'FOX_LIDAR_LINEAR') ?? DEFAULTS.lidarLinearPath,
    lidarLinearBaud: asInt(pick(merged, 'FOX_LIDAR_LINEAR_BAUD'), DEFAULTS.lidarLinearBaud),
    lidarLinearDefault: asBool(pick(merged, 'FOX_LIDAR_LINEAR_ENABLE'), DEFAULTS.lidarLinearDefault),
  };
}
