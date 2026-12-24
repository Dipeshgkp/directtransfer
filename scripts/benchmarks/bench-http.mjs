import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const RESULTS_PATH = path.resolve('docs/benchmarks/results/results-http.json');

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
    child.stderr.on('data', (chunk) => {
      // ignore unless startup fails
    });
    setTimeout(() => {
      if (!started) reject(new Error('Server failed to start within 5s'));
    }, 5000);
  });
}

function stats(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(3)),
    avgMs: Number((sum / sorted.length).toFixed(3)),
    medianMs: Number(median.toFixed(3)),
    p95Ms: Number(sorted[p95Idx].toFixed(3)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(3)),
  };
}

async function benchEndpoint(endpoint, runs = 5, reqsPerRun = 50) {
  // Warm-up
  for (let i = 0; i < 20; i++) {
    await fetch(`${BASE_URL}${endpoint}`);
  }

  const allLatencies = [];
  const runMedians = [];
  let errors = 0;

  for (let r = 0; r < runs; r++) {
    const runLatencies = [];
    for (let i = 0; i < reqsPerRun; i++) {
      const t0 = performance.now();
      const res = await fetch(`${BASE_URL}${endpoint}`);
      await res.arrayBuffer();
      const t1 = performance.now();
      if (!res.ok) errors++;
      runLatencies.push(t1 - t0);
      allLatencies.push(t1 - t0);
    }
    runMedians.push(stats(runLatencies).medianMs);
  }

  return {
    endpoint,
    runs,
    totalRequests: runs * reqsPerRun,
    errors,
    ...stats(allLatencies),
    runMediansMs: runMedians,
  };
}

async function benchConcurrency(endpoint, concurrencyList = [50, 100, 250]) {
  const results = [];
  for (const c of concurrencyList) {
    const latencies = [];
    let errors = 0;
    const t0 = performance.now();
    await Promise.all(
      Array.from({ length: c }, async () => {
        const s0 = performance.now();
        try {
          const res = await fetch(`${BASE_URL}${endpoint}`);
          await res.arrayBuffer();
          if (!res.ok) errors++;
        } catch {
          errors++;
        }
        latencies.push(performance.now() - s0);
      })
    );
    const totalMs = performance.now() - t0;
    results.push({
      endpoint,
      concurrency: c,
      totalTimeMs: Number(totalMs.toFixed(2)),
      throughputReqPerSec: Number(((c / totalMs) * 1000).toFixed(2)),
      errors,
      ...stats(latencies),
    });
  }
  return results;
}

async function main() {
  const server = await startServer();
  try {
    const sequential = [];
    for (const ep of ['/health', '/api/ice-servers', '/.well-known/security.txt', '/']) {
      sequential.push(await benchEndpoint(ep, 5, 50));
    }

    const concurrentHealth = await benchConcurrency('/health', [50, 100, 250, 500]);
    const concurrentIce = await benchConcurrency('/api/ice-servers', [50, 100, 250]);

    const output = {
      timestamp: new Date().toISOString(),
      port: PORT,
      sequential,
      concurrent: [...concurrentHealth, ...concurrentIce],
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
