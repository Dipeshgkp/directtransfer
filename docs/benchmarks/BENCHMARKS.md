# DirectTransfer — Performance & Scalability Benchmarks

> **Important Context:** All measurements below were executed on **isolated local loopback (`127.0.0.1`)** under synthetic test workloads. They **do not** represent real-world internet throughput, WebRTC peer-to-peer throughput over NAT/WAN, or production user traffic.

---

## 1. Benchmark Environment

| Component | Specification |
| :--- | :--- |
| **Operating System** | Microsoft Windows 11 Home Single Language (`10.0.26300`, x64) |
| **CPU** | AMD Ryzen 7 7735HS with Radeon Graphics (16 logical processors) |
| **System RAM** | 15.19 GB |
| **Runtime** | Node.js `v22.19.0`, npm `10.9.3` |
| **Network** | Local loopback (`127.0.0.1`), isolated ports (`3097–3099`) |

---

## 2. Historical Resume-Recorded Baseline (2026-12-22, Pre-Hardening)

These results were recorded prior to the Phase 4 security/authorization hardening and chat removal, and are preserved verbatim in [`docs/benchmarks/results/`](file:///e:/sender/docs/benchmarks/results/):

1. **1,000 MB (~1 GB) E2EE Localhost Relay Transfer:**
   - **Workload:** 1,000 MB (8,000 × 128 KB chunks, `PIPELINE_CONCURRENCY = 8`, ECDH P-256 + AES-256-GCM, SHA-256 verified).
   - **Result:** **8,952.59 ms** (**111.70 MB/s**), 100% SHA-256 match.
   - **Memory Distinction:** Peak **server V8 heap** was **13.09 MB** (peak **server process RSS** was **99.99 MB**). The Node.js benchmark client accumulated chunks in RAM before hashing, reaching **1,092.01 MB** client RSS (unlike browser receivers using OPFS disk streaming).
2. **Bounded Pipeline Speedup (`c=8` vs. `c=1`):**
   - **Workload:** 100 MB encrypted relay transfer (`c=8` over 5 runs vs. `c=1` sequential over 3 runs).
   - **Result:** **122.51 MB/s** avg (`819.75 ms`) vs. **93.20 MB/s** avg (`1,073.51 ms`) = **+31.4% higher relay throughput**.
3. **Isolated `RoomManager` Scaling (50,000 Room Objects):**
   - **Workload:** Direct in-process instantiation of `100`, `1,000`, `10,000`, and `50,000` `EphemeralRoom` objects in `RoomManager`, followed by 1,000 OTP and UUID lookups and a `purgeExpiredRooms()` sweep.
   - **Result at 50,000 rooms:** Created in **128.77 ms** (**37.96 MB** heap delta); 1,000 OTP lookups averaged **0.0011 ms** (median **0.0009 ms**, p95 **0.0018 ms**); `purgeExpiredRooms()` sweep took **2.046 ms**.
   - **Important Distinction:** Creating 50,000 room objects in RAM tests hash-map indexing ($O(1)$ average lookup complexity) and memory density—it **does not** simulate 50,000 simultaneous open WebSocket/WebRTC network connections.
4. **Other Recorded Local Benchmarks (2026-12-22):**
   - **500 MB Encrypted Relay (`c=8`):** `3,808.52 ms` (**131.28 MB/s**), SHA-256 verified, server peak heap **12.17 MB** (RSS **90.73 MB**).
   - **10 MB Encrypted Relay (`c=8`, 5 runs):** Avg `89.90 ms` (median `90.03 ms`), avg **111.62 MB/s**.
   - **5 Simultaneous 20 MB Encrypted Sessions (100 MB aggregate):** `974.85 ms` wall time (**102.58 MB/s** aggregate), 5/5 SHA-256 match.
   - **Web Crypto (`AES-256-GCM`, 100 MB @ 128 KB, 5 runs):** Encrypt avg **614.59 MB/s**, Decrypt avg **410.44 MB/s**; **ECDH P-256** median **1.847 ms**; **PBKDF2 (100k)** median **41.945 ms**.
   - **HTTP Endpoints (`PORT=3099`):** `GET /health` median **1.063 ms** (`2,311.12 req/s` at 500 concurrent requests, 0 errors); `GET /api/ice-servers` median **0.741 ms** (`3,817.74 req/s` at 250 concurrent requests, 0 errors).
   - **`RateLimiter` Burst:** 50,000 failure events across 10,000 simulated IPs in **7.81 ms** (**6,403,278 ops/sec**).

---

## 3. Benchmark Limitations

- **Localhost Loopback Only:** `127.0.0.1` bypasses physical NICs, internet RTT, packet loss, and ISP bandwidth limits.
- **WebRTC P2P Throughput:** **`NOT VERIFIED`** in automated CLI benchmarks (Node.js lacks a native `RTCPeerConnection` runtime).
- **Browser OPFS Multi-GB Streaming:** **`NOT VERIFIED`** in automated CLI benchmarks.
- **Single-Process State:** All throughput and room counts reflect a single Node.js instance.

---

## 4. Reproduction Commands

```bash
# Build production artifacts first
npm run build

# 1. HTTP latency & concurrency benchmark (port 3099)
node scripts/benchmarks/bench-http.mjs

# 2. Web Crypto (ECDH, PBKDF2, AES-256-GCM) benchmark
node scripts/benchmarks/bench-crypto.mjs

# 3. RoomManager (100 -> 50k objects) & RateLimiter benchmark
node scripts/benchmarks/bench-room-manager.mjs

# 4. Full E2EE Socket.IO Relay benchmark (10 MB -> 1 GB, concurrency, limits)
node scripts/benchmarks/bench-relay-transfer.mjs
```
