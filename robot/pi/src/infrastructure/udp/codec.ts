/**
 * Кодек кадров FX. Домен протокола не знает про dgram — только байты.
 */

import {
  FX_HEADER_LEN,
  FX_MAGIC0,
  FX_MAGIC1,
  FX_MAX_DGRAM,
  FX_VER,
  type FxFrame,
  type HelloPayload,
  type TelemPayload,
} from '../../domain/protocol/piS3.js';

export function encodeFrame(type: number, seq: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  if (payload.length > FX_MAX_DGRAM - FX_HEADER_LEN) {
    throw new Error(`payload слишком длинный: ${payload.length}`);
  }
  const out = Buffer.alloc(FX_HEADER_LEN + payload.length);
  out[0] = FX_MAGIC0;
  out[1] = FX_MAGIC1;
  out[2] = FX_VER;
  out[3] = type & 0xff;
  out.writeUInt16LE(seq & 0xffff, 4);
  out.writeUInt16LE(payload.length, 6);
  payload.copy(out, FX_HEADER_LEN);
  return out;
}

/** Битый кадр → null: короткий, чужой magic, неизвестный ver, длина не сходится. */
export function decodeFrame(buf: Buffer): FxFrame | null {
  if (buf.length < FX_HEADER_LEN || buf.length > FX_MAX_DGRAM) return null;
  if (buf[0] !== FX_MAGIC0 || buf[1] !== FX_MAGIC1) return null;
  if (buf[2] !== FX_VER) return null;
  const len = buf.readUInt16LE(6);
  if (FX_HEADER_LEN + len !== buf.length) return null;
  return {
    ver: buf[2],
    type: buf[3],
    seq: buf.readUInt16LE(4),
    payload: buf.subarray(FX_HEADER_LEN),
  };
}

export function decodeHello(payload: Buffer): HelloPayload | null {
  if (payload.length < 8) return null;
  return {
    protoVer: payload[0],
    fwMajor: payload[1],
    fwMinor: payload[2],
    fwPatch: payload[3],
    driver: payload[4],
    bootId: payload.readUInt16LE(6),
  };
}

export function decodeTelem(payload: Buffer): TelemPayload | null {
  if (payload.length < 16) return null;
  return {
    leftApplied: payload.readInt16LE(0),
    rightApplied: payload.readInt16LE(2),
    stopMode: payload[4],
    flags: payload[5],
    rssi: payload.readInt8(6),
    heapKb: payload.readUInt16LE(8),
    cmdAgeMs: payload.readUInt16LE(10),
    rxErr: payload.readUInt16LE(12),
  };
}

export function encodeDrive(left: number, right: number, stopMode: number, flags: number): Buffer {
  const p = Buffer.alloc(6);
  p.writeInt16LE(left, 0);
  p.writeInt16LE(right, 2);
  p[4] = stopMode & 0xff;
  p[5] = flags & 0xff;
  return p;
}

export function encodeHello(h: HelloPayload): Buffer {
  const p = Buffer.alloc(8);
  p[0] = h.protoVer;
  p[1] = h.fwMajor;
  p[2] = h.fwMinor;
  p[3] = h.fwPatch;
  p[4] = h.driver;
  p[5] = 0;
  p.writeUInt16LE(h.bootId, 6);
  return p;
}

export function encodeTelem(t: TelemPayload): Buffer {
  const p = Buffer.alloc(16);
  p.writeInt16LE(t.leftApplied, 0);
  p.writeInt16LE(t.rightApplied, 2);
  p[4] = t.stopMode;
  p[5] = t.flags;
  p.writeInt8(t.rssi, 6);
  p[7] = 0;
  p.writeUInt16LE(t.heapKb, 8);
  p.writeUInt16LE(t.cmdAgeMs, 10);
  p.writeUInt16LE(t.rxErr, 12);
  p.writeUInt16LE(0, 14);
  return p;
}
