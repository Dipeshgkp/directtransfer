import { spawn } from 'node:child_process';
import crypto, { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { io } = require('../../client/node_modules/socket.io-client');

const PORT = 3097;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const RESULTS_PATH = path.resolve('docs/benchmarks/results/results-security-isolated.json');

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['server/dist/index.js'], {
      env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    child.stdout.on('data', (chunk) => {
      if (!started && chunk.toString().includes(`localhost:${PORT}`)) {
        started = true;
        resolve(child);
      }
    });
    setTimeout(() => {
      if (!started) reject(new Error('Server failed to start within 5s'));
    }, 5000);
  });
}

async function main() {
  const server = await startServer();
  const checks = [];
  const record = (name, passed, detail = '') => {
    checks.push({ name, passed: !!passed, detail });
  };

  try {
    // 1. Security Headers & security.txt
    const secRes = await fetch(`${BASE_URL}/.well-known/security.txt`);
    const secBody = await secRes.text();
    record('security.txt HTTP 200', secRes.status === 200);
    record('security.txt contact', secBody.includes('security@directtransfer.in'));
    record('X-Content-Type-Options: nosniff', secRes.headers.get('x-content-type-options') === 'nosniff');
    record('X-Frame-Options: DENY', secRes.headers.get('x-frame-options') === 'DENY');
    record('Referrer-Policy: no-referrer', secRes.headers.get('referrer-policy') === 'no-referrer');
    record('Permissions-Policy header present', !!(secRes.headers.get('permissions-policy')?.includes('camera=(self)')));

    // 2. Room 2-peer ceiling
    const s1 = io(BASE_URL, { transports: ['websocket'] });
    const r1 = io(BASE_URL, { transports: ['websocket'] });
    const r2 = io(BASE_URL, { transports: ['websocket'] });
    await Promise.all([
      new Promise((r) => s1.on('connect', r)),
      new Promise((r) => r1.on('connect', r)),
      new Promise((r) => r2.on('connect', r)),
    ]);
    const cr = await new Promise((r) => s1.emit('create-room', { senderPublicKey: 'pk1', filesMeta: [] }, r));
    record('Create room with 6-digit OTP', cr.success && /^\d{6}$/.test(cr.otp), cr.otp);

    const jr1 = await new Promise((r) => r1.emit('join-room', { otp: cr.otp, receiverPublicKey: 'pk2' }, r));
    record('First receiver joins room', jr1.success);

    const jr2 = await new Promise((r) => r2.emit('join-room', { otp: cr.otp, receiverPublicKey: 'pk3' }, r));
    record('3rd peer strictly rejected (2-peer ceiling)', !jr2.success);
    s1.disconnect();
    r1.disconnect();
    r2.disconnect();

    // 3. IP Brute-Force Rate Limiter (5 failures -> lockout)
    const attacker = io(BASE_URL, { transports: ['websocket'], extraHeaders: { 'x-forwarded-for': '203.0.113.55' } });
    await new Promise((r) => attacker.on('connect', r));
    let lockedOut = false;
    for (let i = 0; i < 6; i++) {
      const res = await new Promise((r) => attacker.emit('join-room', { otp: '000000' }, r));
      if (res.error && res.error.includes('Locked out')) lockedOut = true;
    }
    record('5-attempt IP OTP brute-force lockout', lockedOut);
    attacker.disconnect();

    // 4. Per-room failed-attempt destruction (5 failed attempts)
    const host = io(BASE_URL, { transports: ['websocket'] });
    await new Promise((r) => host.on('connect', r));
    const hr = await new Promise((r) => host.emit('create-room', { senderPublicKey: 'pk', filesMeta: [] }, r));
    const destroyedPromise = new Promise((r) => host.on('room-destroyed', r));
    for (let i = 0; i < 5; i++) {
      host.emit('failed-room-attempt', { roomId: hr.roomId });
    }
    const destroyedEvt = await destroyedPromise;
    record('Per-room 5-attempt self-destruction', !!(destroyedEvt && destroyedEvt.roomId === hr.roomId));
    host.disconnect();

    // 5. AES-256-GCM tamper rejection
    const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const iv = crypto.randomBytes(12);
    const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from('secret payload')));
    ct[0] ^= 0xff; // Flip 1 byte
    let tamperRejected = false;
    try {
      await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    } catch {
      tamperRejected = true;
    }
    record('AES-256-GCM tamper authentication rejection', tamperRejected);

    // 6. Create-room IP rate limit (20/min)
    const flooder = io(BASE_URL, { transports: ['websocket'], extraHeaders: { 'x-forwarded-for': '203.0.113.99' } });
    await new Promise((r) => flooder.on('connect', r));
    let createBlockedAt = -1;
    for (let i = 1; i <= 22; i++) {
      const res = await new Promise((r) => flooder.emit('create-room', { senderPublicKey: 'pk', filesMeta: [] }, r));
      if (!res.success && res.error?.includes('Rate limit exceeded')) {
        createBlockedAt = i;
        break;
      }
    }
    record('create-room 20/min IP rate limit enforced', createBlockedAt === 21, `Blocked at attempt #${createBlockedAt}`);
    flooder.disconnect();

    const output = {
      timestamp: new Date().toISOString(),
      totalChecks: checks.length,
      passedChecks: checks.filter((c) => c.passed).length,
      checks,
    };

    fs.writeFileSync(RESULTS_PATH, JSON.stringify(output, null, 2));
    console.log(JSON.stringify(output, null, 2));
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
