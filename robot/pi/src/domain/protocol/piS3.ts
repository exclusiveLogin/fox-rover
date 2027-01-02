/**
 * Константы протокола Pi ↔ ESP32-S3.
 * Канон: docs/sdd/protocol-pi-s3.md. Кадры little-endian, magic FX, ver=1.
 */

export const FX_MAGIC0 = 0x46;
export const FX_MAGIC1 = 0x58;
export const FX_VER = 1;
export const FX_HEADER_LEN = 8;
export const FX_MAX_DGRAM = 64;

export const FxType = {
  drive: 0x01,
  keepalive: 0x02,
  estop: 0x03,
  telem: 0x81,
  hello: 0x82,
} as const;

export type FxTypeId = (typeof FxType)[keyof typeof FxType];

export type HelloPayload = {
  protoVer: number;
  fwMajor: number;
  fwMinor: number;
  fwPatch: number;
  driver: number;
  bootId: number;
};

export type TelemPayload = {
  leftApplied: number;
  rightApplied: number;
  stopMode: number;
  flags: number;
  rssi: number;
  heapKb: number;
  cmdAgeMs: number;
  rxErr: number;
};

export type FxFrame = {
  ver: number;
  type: number;
  seq: number;
  payload: Buffer;
};
