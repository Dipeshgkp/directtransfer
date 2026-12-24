import { performance } from 'node:perf_hooks';
import { webcrypto, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const crypto = webcrypto;
const RESULTS_PATH = path.resolve('docs/benchmarks/results/results-crypto.json');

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

async function benchEcdh(runs = 5) {
  // Warm-up
  for (let i = 0; i < 3; i++) {
    const a = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const b = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const spki = await crypto.subtle.exportKey('spki', b.publicKey);
    const imp = await crypto.subtle.importKey('spki', spki, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    await crypto.subtle.deriveKey({ name: 'ECDH', public: imp }, a.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const a = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const b = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const spki = await crypto.subtle.exportKey('spki', b.publicKey);
    const imp = await crypto.subtle.importKey('spki', spki, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    await crypto.subtle.deriveKey({ name: 'ECDH', public: imp }, a.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    times.push(performance.now() - t0);
  }
  return { runs, unit: 'ms', ...stats(times), rawRunsMs: times.map((t) => Number(t.toFixed(3))) };
}

async function benchPbkdf2(runs = 5) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const pwKey = await crypto.subtle.importKey('raw', enc.encode('benchmark-password-123'), { name: 'PBKDF2' }, false, ['deriveKey']);
  // Warm-up
  await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, pwKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, pwKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    times.push(performance.now() - t0);
  }
  return { runs, iterations: 100000, unit: 'ms', ...stats(times), rawRunsMs: times.map((t) => Number(t.toFixed(3))) };
}

async function benchAesGcmChunks(totalMB, chunkKB, runs = 5) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const chunkBytes = chunkKB * 1024;
  const totalBytes = totalMB * 1024 * 1024;
  const numChunks = Math.ceil(totalBytes / chunkBytes);
  const sampleChunk = new Uint8Array(randomBytes(chunkBytes));

  // Warm-up 10 chunks
  for (let i = 0; i < 10; i++) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, sampleChunk);
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, enc);
  }

  const encThroughput = [];
  const decThroughput = [];
  const encTimesMs = [];
  const decTimesMs = [];

  for (let r = 0; r < runs; r++) {
    // Encrypt pass
    const encryptedChunks = new Array(numChunks);
    const ivs = new Array(numChunks);
    const tEnc0 = performance.now();
    for (let i = 0; i < numChunks; i++) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      ivs[i] = iv;
      encryptedChunks[i] = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, sampleChunk);
    }
    const encMs = performance.now() - tEnc0;
    encTimesMs.push(encMs);
    encThroughput.push((totalMB / (encMs / 1000)));

    // Decrypt pass
    const tDec0 = performance.now();
    for (let i = 0; i < numChunks; i++) {
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivs[i] }, key, encryptedChunks[i]);
    }
    const decMs = performance.now() - tDec0;
    decTimesMs.push(decMs);
    decThroughput.push((totalMB / (decMs / 1000)));
  }

  return {
    totalMB,
    chunkKB,
    numChunks,
    runs,
    encryptTimeMs: stats(encTimesMs),
    encryptThroughputMBps: stats(encThroughput),
    decryptTimeMs: stats(decTimesMs),
    decryptThroughputMBps: stats(decThroughput),
  };
}

async function main() {
  const ecdh = await benchEcdh(5);
  const pbkdf2 = await benchPbkdf2(5);
  const aes10MB_64KB = await benchAesGcmChunks(10, 64, 5);
  const aes10MB_128KB = await benchAesGcmChunks(10, 128, 5);
  const aes100MB_128KB = await benchAesGcmChunks(100, 128, 5);

  const output = {
    timestamp: new Date().toISOString(),
    ecdhP256Handshake: ecdh,
    pbkdf2Derivation: pbkdf2,
    aesGcmChunks: [aes10MB_64KB, aes10MB_128KB, aes100MB_128KB],
  };

  fs.writeFileSync(RESULTS_PATH, JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
