#!/usr/bin/env node
/**
 * Fake ESP32-S3: шлёт HELLO и TELEM ver=1 на Pi :42002.
 * Для host-DoD слайса 02. Не заменяет живую плату.
 */

import dgram from 'node:dgram';

const magic0 = 0x46;
const magic1 = 0x58;

function encode(type, seq, payload) {
  const out = Buffer.alloc(8 + payload.length);
  out[0] = magic0;
  out[1] = magic1;
  out[2] = 1;
  out[3] = type;
  out.writeUInt16LE(seq, 4);
  out.writeUInt16LE(payload.length, 6);
  payload.copy(out, 8);
  return out;
}

function hello(seq) {
  const p = Buffer.alloc(8);
  p[0] = 1;
  p[1] = 0;
  p[2] = 2;
  p[3] = 0;
  p[4] = 1;
  p.writeUInt16LE(0x1111, 6);
  return encode(0x82, seq, p);
}

function telem(seq) {
  const p = Buffer.alloc(16);
  p.writeInt16LE(0, 0);
  p.writeInt16LE(0, 2);
  p[6] = (-55) & 0xff;
  p.writeUInt16LE(200, 8);
  return encode(0x81, seq, p);
}

const port = Number.parseInt(process.env.FOX_UDP_TELEM_PORT ?? '42002', 10);
const host = process.env.FOX_FAKE_S3_PI ?? '127.0.0.1';
const sock = dgram.createSocket('udp4');
let seq = 1;

function send(buf) {
  sock.send(buf, port, host);
}

send(hello(seq++));
const iv = setInterval(() => {
  send(telem(seq++));
}, 50);

const helloIv = setInterval(() => {
  send(hello(seq++));
}, 2000);

function stop() {
  clearInterval(iv);
  clearInterval(helloIv);
  sock.close();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const ms = Number.parseInt(process.env.FOX_FAKE_S3_MS ?? '0', 10);
if (ms > 0) {
  setTimeout(stop, ms);
}
