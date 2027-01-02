/**
 * LDS01: пакет 22 байта, старт 0xFA, индекс 0xA0–0xF9.
 * Канон разбора: exclusiveLogin/pylidar lidar_reader.py.
 */

export type LdsReading = {
  angle: number;
  distance: number | null;
  intensity: number;
};

export type LdsPacket = {
  speed_rpm: number;
  readings: LdsReading[];
};

export const LDS_PACKET = 22;

/** Разбор одного кадра. Чексумму не режем — как в pylidar. */
export function parseLdsPacket(pkt: Buffer, reverse = true): LdsPacket | null {
  if (pkt.length !== LDS_PACKET) return null;
  if (pkt[0] !== 0xfa) return null;
  const idx = pkt[1];
  if (idx < 0xa0 || idx > 0xf9) return null;

  const index = idx - 0xa0;
  const speed = pkt.readUInt16LE(2) / 64;
  const readings: LdsReading[] = [];
  for (let i = 0; i < 4; i += 1) {
    const off = 4 + i * 4;
    const b0 = pkt[off];
    const b1 = pkt[off + 1];
    const b2 = pkt[off + 2];
    const b3 = pkt[off + 3];
    const invalid = b1 === 0x80;
    const distance = b0 | (b1 << 8);
    const intensity = b2 | (b3 << 8);
    let angle = index * 4 + i;
    if (reverse) angle = (360 - angle) % 360;
    readings.push({
      angle,
      distance: invalid ? null : distance,
      intensity,
    });
  }
  return { speed_rpm: speed, readings };
}

/** Копит поток и отдаёт целые пакеты. Битый байт сдвигает окно на 1. */
export class LdsAssembler {
  private buf = Buffer.alloc(0);

  push(chunk: Buffer): Buffer[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out: Buffer[] = [];
    while (this.buf.length >= 2) {
      const start = this.buf.indexOf(0xfa);
      if (start < 0) {
        this.buf = Buffer.alloc(0);
        break;
      }
      if (start > 0) this.buf = this.buf.subarray(start);
      if (this.buf.length < 2) break;
      const idx = this.buf[1];
      if (idx < 0xa0 || idx > 0xf9) {
        this.buf = this.buf.subarray(1);
        continue;
      }
      if (this.buf.length < LDS_PACKET) break;
      out.push(Buffer.from(this.buf.subarray(0, LDS_PACKET)));
      this.buf = this.buf.subarray(LDS_PACKET);
    }
    return out;
  }
}
