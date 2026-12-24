import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import crypto, { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { io } = require('../../client/node_modules/socket.io-client');

const PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const RESULTS_PATH = path.resolve('docs/benchmarks/results/results-relay-transfer.json');
const subtle = webcrypto.subtle;

let serverPeakRssMB = 0;
let serverPeakHeapMB = 0;

function resetServerMemPeak() {
  serverPeakRssMB = 0;
  serverPeakHeapMB = 0;
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [
      '--input-type=module',
      '-e',
      `import './server/dist/index.js'; setInterval(() => console.log('MEM:' + JSON.stringify(process.memoryUsage())), 150);`,
    ], {
      env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    child.stdout.on('data', (chunk) => {
      const lines = chunk.toString().split('\n');
      for (const line of lines) {
        if (!started && line.includes(`localhost:${PORT}`)) {
          started = true;
          resolve(child);
        }
        if (line.startsWith('MEM:')) {
          try {
            const mu = JSON.parse(line.slice(4));
            serverPeakRssMB = Math.max(serverPeakRssMB, mu.rss / (1024 * 1024));
            serverPeakHeapMB = Math.max(serverPeakHeapMB, mu.heapUsed / (1024 * 1024));
          } catch {}
        }
      }
    });
    setTimeout(() => {
      if (!started) reject(new Error('Server failed to start within 5s'));
    }, 5000);
  });
}

function stats(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    min: Number(sorted[0].toFixed(3)),
    avg: Number((sum / sorted.length).toFixed(3)),
    median: Number(median.toFixed(3)),
    p95: Number(sorted[p95Idx].toFixed(3)),
    max: Number(sorted[sorted.length - 1].toFixed(3)),
  };
}

async function runSingleRelayTransfer({ totalMB, chunkKB = 128, concurrency = 8, encrypt = true }) {
  const totalBytes = totalMB * 1024 * 1024;
  const chunkSize = chunkKB * 1024;
  const totalChunks = Math.ceil(totalBytes / chunkSize);

  // Create deterministic 128 KB source block to repeat without allocating 1 GB upfront in sender
  const baseBlock = crypto.randomBytes(chunkSize);
  const senderHash = crypto.createHash('sha256');
  for (let i = 0; i < totalChunks; i++) {
    const len = i === totalChunks - 1 ? totalBytes - i * chunkSize : chunkSize;
    senderHash.update(len === chunkSize ? baseBlock : baseBlock.subarray(0, len));
  }
  const expectedSha256 = senderHash.digest('hex');

  const sender = io(BASE_URL, { transports: ['websocket'] });
  const receiver = io(BASE_URL, { transports: ['websocket'] });

  await Promise.all([
    new Promise((res) => sender.on('connect', res)),
    new Promise((res) => receiver.on('connect', res)),
  ]);

  // ECDH key agreement
  const sKp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  const rKp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  const sPub = Buffer.from(await subtle.exportKey('spki', sKp.publicKey)).toString('base64url');
  const rPub = Buffer.from(await subtle.exportKey('spki', rKp.publicKey)).toString('base64url');

  const roomRes = await new Promise((res) => {
    sender.emit('create-room', {
      senderPublicKey: sPub,
      filesMeta: [{ name: `bench_${totalMB}mb.bin`, size: totalBytes, type: 'application/octet-stream' }],
      selfDestruct: true,
    }, res);
  });
  if (!roomRes?.success) throw new Error('create-room failed: ' + JSON.stringify(roomRes));

  const joinRes = await new Promise((res) => {
    receiver.emit('join-room', { otp: roomRes.otp, receiverPublicKey: rPub, hasKeyFromHash: false }, res);
  });
  if (!joinRes?.success) throw new Error('join-room failed: ' + JSON.stringify(joinRes));

  const impRPub = await subtle.importKey('spki', Buffer.from(rPub, 'base64url'), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const impSPub = await subtle.importKey('spki', Buffer.from(sPub, 'base64url'), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const sKey = await subtle.deriveKey({ name: 'ECDH', public: impRPub }, sKp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const rKey = await subtle.deriveKey({ name: 'ECDH', public: impSPub }, rKp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  const receiverHash = crypto.createHash('sha256');
  let receivedChunks = 0;
  let peakClientHeapMB = process.memoryUsage().heapUsed / (1024 * 1024);
  let peakClientRssMB = process.memoryUsage().rss / (1024 * 1024);

  const eofPromise = new Promise((resolve, reject) => {
    const pendingDecrypts = [];
    receiver.on('relay-chunk', (data) => {
      const p = (async () => {
        let plain;
        if (encrypt) {
          const buf = new Uint8Array(data.encryptedData);
          const iv = buf.subarray(0, 12);
          const ct = buf.subarray(12);
          plain = Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, rKey, ct));
        } else {
          plain = Buffer.from(data.encryptedData);
        }
        return { idx: data.chunkIndex, plain };
      })();
      pendingDecrypts.push(p);
    });

    receiver.on('transfer-error', (err) => reject(new Error(err?.error || 'transfer-error')));

    receiver.on('relay-eof', async () => {
      try {
        const items = await Promise.all(pendingDecrypts);
        items.sort((a, b) => a.idx - b.idx);
        for (const it of items) {
          receiverHash.update(it.plain);
          receivedChunks++;
        }
        resolve();
      } catch (e) {
        reject(e);
      }
    });
  });

  const t0 = performance.now();
  resetServerMemPeak();
  sender.emit('switch-to-relay', { roomId: roomRes.roomId, reason: 'Benchmark', declaredBytes: totalBytes });
  sender.emit('relay-meta', {
    roomId: roomRes.roomId,
    files: [{ name: `bench_${totalMB}mb.bin`, size: totalBytes, type: 'application/octet-stream' }],
  });

  const inFlight = new Set();
  for (let i = 0; i < totalChunks; i++) {
    const len = i === totalChunks - 1 ? totalBytes - i * chunkSize : chunkSize;
    const plainSlice = len === chunkSize ? baseBlock : baseBlock.subarray(0, len);

    let payloadBuf = plainSlice;
    if (encrypt) {
      const iv = crypto.randomBytes(12);
      const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, sKey, plainSlice);
      payloadBuf = Buffer.concat([iv, Buffer.from(ct)]);
    }

    const sendPromise = new Promise((res) => {
      sender.emit('relay-chunk', {
        roomId: roomRes.roomId,
        fileIndex: 0,
        chunkIndex: i,
        totalChunks,
        encryptedData: payloadBuf,
      }, res);
    });

    inFlight.add(sendPromise);
    sendPromise.finally(() => inFlight.delete(sendPromise));
    if (inFlight.size >= concurrency) {
      await Promise.race(inFlight);
    }

    if (i % 200 === 0) {
      const mu = process.memoryUsage();
      peakClientHeapMB = Math.max(peakClientHeapMB, mu.heapUsed / (1024 * 1024));
      peakClientRssMB = Math.max(peakClientRssMB, mu.rss / (1024 * 1024));
    }
  }
  await Promise.all(inFlight);
  sender.emit('relay-eof', { roomId: roomRes.roomId });

  await eofPromise;
  const elapsedMs = performance.now() - t0;

  const actualSha256 = receiverHash.digest('hex');
  const integrityMatch = actualSha256 === expectedSha256;

  sender.emit('confirm-receipt', { roomId: roomRes.roomId });
  sender.disconnect();
  receiver.disconnect();

  return {
    totalMB,
    chunkKB,
    concurrency,
    encrypt,
    totalChunks,
    receivedChunks,
    elapsedMs: Number(elapsedMs.toFixed(2)),
    throughputMBps: Number((totalMB / (elapsedMs / 1000)).toFixed(2)),
    integrityMatch,
    peakClientHeapMB: Number(peakClientHeapMB.toFixed(2)),
    peakClientRssMB: Number(peakClientRssMB.toFixed(2)),
    peakServerHeapMB: Number(serverPeakHeapMB.toFixed(2)),
    peakServerRssMB: Number(serverPeakRssMB.toFixed(2)),
  };
}

async function testLimitAndInterruption() {
  // 1. Test > 1 GB relay cap rejection (1050 MB)
  const s1 = io(BASE_URL, { transports: ['websocket'] });
  await new Promise((res) => s1.on('connect', res));
  const r1 = await new Promise((res) => s1.emit('create-room', { senderPublicKey: 'k', filesMeta: [] }, res));
  const errPromise = new Promise((res) => s1.on('transfer-error', res));
  s1.emit('switch-to-relay', { roomId: r1.roomId, reason: 'Limit test', declaredBytes: 1050 * 1024 * 1024 });
  const limitErr = await errPromise;
  s1.disconnect();

  // 2. Test mid-transfer interruption
  const s2 = io(BASE_URL, { transports: ['websocket'] });
  const rx2 = io(BASE_URL, { transports: ['websocket'] });
  await Promise.all([new Promise((res) => s2.on('connect', res)), new Promise((res) => rx2.on('connect', res))]);
  const r2 = await new Promise((res) => s2.emit('create-room', { senderPublicKey: 'k', filesMeta: [] }, res));
  await new Promise((res) => rx2.emit('join-room', { otp: r2.otp, receiverPublicKey: 'k2' }, res));
  const peerDiscPromise = new Promise((res) => rx2.on('peer-disconnected', res));
  s2.disconnect();
  const peerDisc = await peerDiscPromise;
  rx2.disconnect();

  // 3. Test 10 concurrent relays limit (11th rejected)
  const sockets = [];
  const rooms = [];
  for (let i = 0; i < 11; i++) {
    const sc = io(BASE_URL, { transports: ['websocket'] });
    await new Promise((res) => sc.on('connect', res));
    const cr = await new Promise((res) => sc.emit('create-room', { senderPublicKey: 'k', filesMeta: [] }, res));
    sockets.push(sc);
    rooms.push(cr.roomId);
  }
  let eleventhBlocked = false;
  for (let i = 0; i < 10; i++) {
    sockets[i].emit('switch-to-relay', { roomId: rooms[i], declaredBytes: 1024 });
  }
  await new Promise((r) => setTimeout(r, 100));
  const err11Promise = new Promise((res) => {
    sockets[10].on('transfer-error', (e) => res(e));
    setTimeout(() => res(null), 500);
  });
  sockets[10].emit('switch-to-relay', { roomId: rooms[10], declaredBytes: 1024 });
  const err11 = await err11Promise;
  if (err11 && err11.error && err11.error.includes('max 10 concurrent')) {
    eleventhBlocked = true;
  }
  sockets.forEach((s) => s.disconnect());

  return {
    relay1GBCapEnforced: !!(limitErr?.error && limitErr.error.includes('1 GB')),
    midTransferDisconnectNotified: !!(peerDisc && peerDisc.roomId === r2.roomId),
    max10ConcurrentRelaysEnforced: eleventhBlocked,
  };
}

async function testConcurrentTransfers(sessionCount = 5, mbPerSession = 20) {
  const t0 = performance.now();
  resetServerMemPeak();
  const results = await Promise.all(
    Array.from({ length: sessionCount }, () =>
      runSingleRelayTransfer({ totalMB: mbPerSession, chunkKB: 128, concurrency: 8, encrypt: true })
    )
  );
  const totalMs = performance.now() - t0;
  const totalMB = sessionCount * mbPerSession;
  return {
    sessionCount,
    mbPerSession,
    aggregateMB: totalMB,
    wallTimeMs: Number(totalMs.toFixed(2)),
    aggregateThroughputMBps: Number((totalMB / (totalMs / 1000)).toFixed(2)),
    allIntegrityMatch: results.every((r) => r.integrityMatch),
  };
}

async function main() {
  let server = await startServer();
  let suites = [];
  let largeTransfers = [];
  try {
    // Warm-up 2 MB
    await runSingleRelayTransfer({ totalMB: 2, chunkKB: 128, concurrency: 8, encrypt: true });

    for (const mb of [10, 100]) {
      const runs = [];
      for (let i = 0; i < 5; i++) {
        runs.push(await runSingleRelayTransfer({ totalMB: mb, chunkKB: 128, concurrency: 8, encrypt: true }));
      }
      suites.push({
        label: `${mb}MB Encrypted Relay (c=8)`,
        runs: 5,
        elapsedMs: stats(runs.map((r) => r.elapsedMs)),
        throughputMBps: stats(runs.map((r) => r.throughputMBps)),
        allIntegrityMatch: runs.every((r) => r.integrityMatch),
        maxClientRssMB: Math.max(...runs.map((r) => r.peakClientRssMB)),
        maxServerRssMB: Math.max(...runs.map((r) => r.peakServerRssMB)),
        maxServerHeapMB: Math.max(...runs.map((r) => r.peakServerHeapMB)),
      });
    }

    // Pipeline concurrency comparison on 100 MB (c=1 vs c=8, 3 runs each)
    const c1Runs = [];
    for (let i = 0; i < 3; i++) {
      c1Runs.push(await runSingleRelayTransfer({ totalMB: 100, chunkKB: 128, concurrency: 1, encrypt: true }));
    }
    suites.push({
      label: '100MB Encrypted Relay Sequential (c=1)',
      runs: 3,
      elapsedMs: stats(c1Runs.map((r) => r.elapsedMs)),
      throughputMBps: stats(c1Runs.map((r) => r.throughputMBps)),
      allIntegrityMatch: c1Runs.every((r) => r.integrityMatch),
      maxServerRssMB: Math.max(...c1Runs.map((r) => r.peakServerRssMB)),
    });

    // Unencrypted 100 MB (c=8) to isolate E2EE overhead in full relay pipeline
    const plainRuns = [];
    for (let i = 0; i < 3; i++) {
      plainRuns.push(await runSingleRelayTransfer({ totalMB: 100, chunkKB: 128, concurrency: 8, encrypt: false }));
    }
    suites.push({
      label: '100MB Unencrypted Relay (c=8)',
      runs: 3,
      elapsedMs: stats(plainRuns.map((r) => r.elapsedMs)),
      throughputMBps: stats(plainRuns.map((r) => r.throughputMBps)),
      allIntegrityMatch: plainRuns.every((r) => r.integrityMatch),
      maxServerRssMB: Math.max(...plainRuns.map((r) => r.peakServerRssMB)),
    });

    // Large file tests: 500 MB & 1000 MB (1 GB)
    const run500 = await runSingleRelayTransfer({ totalMB: 500, chunkKB: 128, concurrency: 8, encrypt: true });
    const run1000 = await runSingleRelayTransfer({ totalMB: 1000, chunkKB: 128, concurrency: 8, encrypt: true });
    largeTransfers = [run500, run1000];
  } finally {
    server.kill();
  }

  // Fresh isolated server instance for multi-session & control/limit tests (resets 20 rooms/min IP limiter)
  await new Promise((r) => setTimeout(r, 500));
  server = await startServer();
  try {
    const concurrent5x20 = await testConcurrentTransfers(5, 20);
    const controls = await testLimitAndInterruption();

    const output = {
      timestamp: new Date().toISOString(),
      suites,
      largeTransfers,
      concurrentSessions: concurrent5x20,
      controlsAndLimits: controls,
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
