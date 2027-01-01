#!/usr/bin/env node
/**
 * Fake ESP32-S3: HELLO/TELEM на Pi :42002, слушает DRIVE на :42001.
 * Host-DoD слайсов 02–03. Живую плату не заменяет.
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

function decode(buf) {
  if (buf.length < 8 || buf[0] !== magic0 || buf[1] !== magic1 || buf[2] !== 1) return null;
  const len = buf.readUInt16LE(6);
  if (8 + len !== buf.length) return null;
  return { type: buf[3], seq: buf.readUInt16LE(4), payload: buf.subarray(8) };
}

function hello(seq) {
  const p = Buffer.alloc(8);
  p[0] = 1;
  p[1] = 0;
  p[2] = 2;
  p[3] = 1;
  p[4] = 1;
  p.writeUInt16LE(0x1111, 6);
  return encode(0x82, seq, p);
}

const guardOn = process.env.FOX_FAKE_GUARD === '1';
const state = { left: 0, right: 0, stop: 0, last: Date.now(), trip: false, estop: false, silence: false };

function telem(seq) {
  const p = Buffer.alloc(16);
  p.writeInt16LE(state.left, 0);
  p.writeInt16LE(state.right, 2);
  p[4] = state.stop;
  p[5] = (state.trip ? 0x01 : 0) | (state.estop ? 0x02 : 0) | (state.left || state.right ? 0x04 : 0);
  p[6] = (-55) & 0xff;
  p.writeUInt16LE(200, 8);
  return encode(0x81, seq, p);
}

const telemPort = Number.parseInt(process.env.FOX_UDP_TELEM_PORT ?? '42002', 10);
const cmdPort = Number.parseInt(process.env.FOX_UDP_CMD_PORT ?? '42001', 10);
const host = process.env.FOX_FAKE_S3_PI ?? '127.0.0.1';
const tx = dgram.createSocket('udp4');
const rx = dgram.createSocket('udp4');
let seq = 1;

function send(buf) {
  tx.send(buf, telemPort, host);
}

function feed() {
  state.last = Date.now();
  state.trip = false;
  state.silence = false;
}

rx.on('message', (msg) => {
  const fr = decode(msg);
  if (!fr) return;
  if (fr.type === 0x01 && fr.payload.length >= 6) {
    const left = fr.payload.readInt16LE(0);
    const right = fr.payload.readInt16LE(2);
    feed();
    if (state.estop && (left !== 0 || right !== 0)) state.estop = false;
    if (state.estop) {
      state.left = 0;
      state.right = 0;
      state.stop = 1;
      return;
    }
    state.left = left;
    state.right = right;
    state.stop = fr.payload[4] ? 1 : 0;
    return;
  }
  if (fr.type === 0x02) {
    feed();
    return;
  }
  if (fr.type === 0x03) {
    feed();
    state.estop = true;
    state.left = 0;
    state.right = 0;
    state.stop = 1;
  }
});

setInterval(() => {
  if (!guardOn) return;
  const age = Date.now() - state.last;
  if (age >= 500 && !state.silence) {
    state.trip = true;
    state.silence = true;
    state.left = 0;
    state.right = 0;
  }
  if (age >= 2000 && state.stop === 0) {
    state.stop = 1;
  }
}, 20);

await new Promise((resolve, reject) => {
  rx.once('error', reject);
  rx.bind(cmdPort, host, resolve);
});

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
  tx.close();
  rx.close();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const ms = Number.parseInt(process.env.FOX_FAKE_S3_MS ?? '0', 10);
if (ms > 0) {
  setTimeout(stop, ms);
}
