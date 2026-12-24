import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { RoomManager } from '../../server/dist/roomManager.js';
import { RateLimiter } from '../../server/dist/rateLimiter.js';

const RESULTS_PATH = path.resolve('docs/benchmarks/results/results-room-manager.json');

function stats(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    minMs: Number(sorted[0].toFixed(4)),
    avgMs: Number((sum / sorted.length).toFixed(4)),
    medianMs: Number(median.toFixed(4)),
    p95Ms: Number(sorted[p95Idx].toFixed(4)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(4)),
  };
}

async function benchRoomScale(targetRooms) {
  const rm = new RoomManager();
  const createdOtps = [];
  const createdIds = [];
  const memBefore = process.memoryUsage().heapUsed;

  const tCreate0 = performance.now();
  for (let i = 0; i < targetRooms; i++) {
    const room = rm.createRoom(`sock_${i}`, 'mock-pub-key', [{ name: 'test.bin', size: 1024, type: 'application/octet-stream' }]);
    createdOtps.push(room.otp);
    createdIds.push(room.roomId);
  }
  const createTotalMs = performance.now() - tCreate0;
  const memAfter = process.memoryUsage().heapUsed;

  // Lookup benchmark (1,000 random OTP & ID lookups across the populated Map)
  const lookupCount = 1000;
  const otpLatencies = [];
  const idLatencies = [];
  for (let i = 0; i < lookupCount; i++) {
    const idx = Math.floor((i / lookupCount) * targetRooms);
    const t0 = performance.now();
    const r1 = rm.getRoomByOtp(createdOtps[idx]);
    otpLatencies.push(performance.now() - t0);
    if (!r1) throw new Error('Lookup by OTP failed');

    const t1 = performance.now();
    const r2 = rm.getRoomById(createdIds[idx]);
    idLatencies.push(performance.now() - t1);
    if (!r2) throw new Error('Lookup by ID failed');
  }

  // Sweep / purge benchmark
  const tPurge0 = performance.now();
  // @ts-ignore calling private purgeExpiredRooms for benchmark
  rm.purgeExpiredRooms();
  const purgeMs = performance.now() - tPurge0;

  rm.dispose();

  return {
    activeRooms: targetRooms,
    createTotalMs: Number(createTotalMs.toFixed(2)),
    createAvgUs: Number(((createTotalMs * 1000) / targetRooms).toFixed(2)),
    heapDeltaMB: Number(((memAfter - memBefore) / (1024 * 1024)).toFixed(2)),
    otpLookup1000: stats(otpLatencies),
    idLookup1000: stats(idLatencies),
    purgeSweepMs: Number(purgeMs.toFixed(3)),
  };
}

function benchRateLimiter() {
  const rl = new RateLimiter(5, 60000, 60000);
  const ipCount = 10000;
  const t0 = performance.now();
  let lockoutsTriggered = 0;
  for (let i = 0; i < ipCount; i++) {
    const ip = `10.0.${Math.floor(i / 255)}.${i % 255}`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = rl.recordFailure(ip);
      if (attempt === 4 && res.blocked) lockoutsTriggered++;
    }
  }
  const totalMs = performance.now() - t0;
  return {
    simulatedIPs: ipCount,
    totalFailureEvents: ipCount * 5,
    lockoutsTriggered,
    totalTimeMs: Number(totalMs.toFixed(2)),
    opsPerSec: Number((((ipCount * 5) / totalMs) * 1000).toFixed(0)),
  };
}

async function main() {
  const scales = [100, 1000, 10000, 50000];
  const roomScaleResults = [];
  for (const s of scales) {
    roomScaleResults.push(await benchRoomScale(s));
  }
  const rateLimiterResult = benchRateLimiter();

  const output = {
    timestamp: new Date().toISOString(),
    roomManagerScaling: roomScaleResults,
    rateLimiterBurst: rateLimiterResult,
  };

  fs.writeFileSync(RESULTS_PATH, JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
