/**
 * TS01: публичный кадр неполный. Берём устойчивые варианты:
 * ASCII-число в мм, либо uint16 LE если похоже на дистанцию.
 * Мусор не валит сервис — range остаётся null.
 */

export function parseTs01Chunk(buf: Buffer): number | null {
  if (!buf.length) return null;
  const text = buf.toString('utf8');
  const m = text.match(/(\d{2,5})\s*(mm)?/i);
  if (m) {
    const n = Number(m[1]);
    if (n >= 20 && n <= 12000) return n;
  }
  if (buf.length >= 2) {
    const le = buf.readUInt16LE(0);
    if (le >= 20 && le <= 12000) return le;
  }
  return null;
}
