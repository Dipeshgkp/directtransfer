# DirectTransfer

Zero-login, client-side encrypted peer-to-peer file transfer platform with hybrid WebRTC DataChannels, automatic WebSocket relay fallback, OPFS streaming, and browser-based PDF utilities.

**Live Demo:** https://direct-transfer.onrender.com/

---

## Project Overview

### Problem Statement
Transferring files between personal mobile devices and shared or public workstations (university computer labs, libraries, print shops) typically forces users to log into personal cloud accounts or messaging apps on untrusted machines. Additionally, campus and corporate Wi-Fi networks frequently block direct peer-to-peer UDP traffic via symmetric NATs and firewalls.

### Solution
DirectTransfer pairs two browsers using an ephemeral **6-digit OTP** or **QR code** without user accounts or server-side disk storage. It attempts a direct **WebRTC `RTCDataChannel`** transfer first and automatically falls back after **5 seconds** to a **backpressure-controlled Socket.IO RAM relay** when direct P2P connectivity is blocked. All file chunks are encrypted client-side using the **Web Crypto API** (`AES-256-GCM`).

---

## Key Features

- **OTP & QR Code Room Pairing:** 6-digit CSPRNG room codes (`crypto.randomInt`) or QR links (`?code=...#key=...`) with strict 2-peer room ceilings and 15-minute base TTL (adaptively extended up to 2 hours during active transfers).
- **Hybrid WebRTC P2P + Socket.IO Relay:** Primary `RTCDataChannel` transfer (64 KB chunks, `256 KB` `bufferedAmount` backpressure) with automatic 5,000 ms fallback to a bounded 8-in-flight WebSocket RAM relay (128 KB chunks).
- **Client-Side Encryption:** `AES-256-GCM` per-chunk encryption with fresh 12-byte random IVs, `ECDH (P-256)` key agreement for manual OTP sessions, URL `#key=` fragment delivery for QR sessions, and optional `PBKDF2` (100,000 SHA-256 iterations) password locking.
- **OPFS Disk Streaming:** Uses the browser's Origin Private File System (`navigator.storage.getDirectory()`) to stream large files (configured up to 10 GB on P2P, 1 GB on relay) directly to sandboxed disk instead of buffering entire files in tab RAM.
- **Receiver Safety Controls:** Mandatory pre-download file inspection with Short Authentication String (SAS) display, path-traversal/Unicode-RLO filename sanitization, and executable/double-extension warnings.
- **Offline Browser PDF Utilities:** Lazy-loaded, Web Worker–isolated tools (`/compress-pdf`, `/image-to-pdf`, `/pdf-to-jpg`) executed locally without uploading document bytes.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, Lucide Icons |
| **Networking & Crypto** | WebRTC (`RTCPeerConnection`, `RTCDataChannel`), Socket.IO Client, Web Crypto API (`AES-GCM`, `ECDH`, `PBKDF2`), STUN/TURN |
| **Browser APIs & Tools** | Origin Private File System (OPFS), Web Workers, `pdf-lib`, `pdfjs-dist`, `jszip`, `qrcode.react`, `jsqr` |
| **Backend** | Node.js 20, Express 4, Socket.IO 4, Helmet 8, CORS |
| **State & Storage** | In-memory ES6 `Map` / `Set` (zero persistent database) |
| **Testing & Deployment** | Node.js automated test & benchmark suites, GitHub Actions CI, Docker (2-stage Alpine), Render |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Sender["Sender Browser (React + Web Crypto + Web Workers)"]
        UI_S["SenderView"]
        TE_S["TransferEngine"]
        CR_S["Web Crypto (ECDH / AES-GCM)"]
        UI_S --> TE_S --> CR_S
    end

    subgraph Server["Node.js Server (Express + Socket.IO)"]
        EXP["Express HTTP + Helmet + CORS"]
        SIO["Socket.IO Signaling & RAM Pipe"]
        RM["RoomManager (In-Memory Maps)"]
        RL["RateLimiter (IP Lockout Maps)"]
        EXP --> SIO
        SIO --> RM
        SIO --> RL
    end

    subgraph Receiver["Receiver Browser (React + Web Crypto + OPFS)"]
        UI_R["ReceiverView"]
        TE_R["TransferEngine"]
        OPFS["OPFS Storage / Memory Fallback"]
        UI_R --> TE_R --> OPFS
    end

    TE_S <-->|"1. Signaling (OTP, SDP, ICE) & Relay Fallback"| SIO
    SIO <-->|"2. Signaling (OTP, SDP, ICE) & Relay Fallback"| TE_R
    TE_S <==>|"3. Primary: Encrypted WebRTC DataChannel"| TE_R
```

See [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) for detailed sequence diagrams, lifecycle states, and trade-offs.

---

## Technical Implementation

### 1. WebRTC P2P & Automatic Relay Fallback
- `TransferEngine.startWebRtc()` (`client/src/lib/transferEngine.ts`) initializes `RTCPeerConnection` using ICE servers from `GET /api/ice-servers` and starts a `5,000 ms` timer (`WEBRTC_TIMEOUT_MS`).
- Over WebRTC, files are sliced into `64 KB` chunks, encrypted with `AES-256-GCM`, and framed with an 8-byte big-endian header (`Uint32 fileIndex`, `Uint32 chunkIndex`). Sending pauses via `waitForDataChannelBuffer()` if `bufferedAmount > 256 KB`.
- If ICE fails or times out, `fallbackToRelay()` switches to Socket.IO, streaming `128 KB` encrypted chunks through a bounded `PIPELINE_CONCURRENCY = 8` window (`Promise.race` + server `ack` callbacks).

### 2. Ephemeral Room Management & Rate Limiting
- `RoomManager` (`server/src/roomManager.ts`) indexes active rooms across `roomsById`, `roomsByOtp`, and `socketToRoom` Maps for $O(1)$ average-case lookups, and runs a 30-second `setInterval` sweep (`purgeExpiredRooms()`).
- `RateLimiter` (`server/src/rateLimiter.ts`) enforces sliding-window IP lockouts (5 failed OTP joins/60s → 60s lockout; 20 room creations/60s), while `RoomManager.recordFailedAttempt()` destroys a room after 5 failed password attempts across all IPs.

### 3. OPFS Streaming & PDF Web Workers
- `OpfsStorage` (`client/src/lib/opfsStorage.ts`) writes decrypted chunks sequentially or out-of-order via `FileSystemWritableFileStream.seek(offset)` + `write(chunk)`, falling back to an in-memory `Map` only if OPFS is unavailable.
- PDF tools (`client/src/tools/`) are registered in `TOOL_REGISTRY` (`client/src/tools/registry.ts`), lazy-loaded via `React.lazy()`, and executed inside dedicated Web Workers.

---

## Engineering Challenges & Solutions

| Challenge | Solution | Trade-off / Limitation |
| :--- | :--- | :--- |
| **Symmetric NATs blocking WebRTC** | Automatic 5s fallback to a pipelined Socket.IO RAM relay (`c=8`). | Relay consumes server bandwidth and is capped at `1 GB`/room and `10` concurrent relays to protect single-node RAM. |
| **Browser OOM on multi-GB downloads** | Stream decrypted chunks directly to OPFS disk (`OpfsStorage`). | If a browser lacks OPFS support, falls back to RAM buffering. |
| **Spoofed `X-Forwarded-For` headers** | Configurable `TRUST_PROXY_HOPS` with right-to-left hop parsing. | Must match actual reverse-proxy hop count in deployment. |
| **Single-process state** | $O(1)$ `Map`/`Set` stores keep deployment simple with zero DB ops. | Cannot scale horizontally across multiple replicas without Redis. |

---

## Data Structures & Algorithms

- **Hash Maps (`Map<string, EphemeralRoom>`):** Dual indexing (`roomsById`, `roomsByOtp`, `socketToRoom`) provides $O(1)$ average-case room lookup, OTP collision checks, and disconnect cleanup.
- **Chunk Reassembly (`Map<number, Map<number, ArrayBuffer>>`):** Orders potentially out-of-order chunks by `chunkIndex` in $O(C)$ time when OPFS is unavailable.
- **Bounded Async Pipeline (`Set<Promise<void>>` + `Promise.race`):** Caps in-flight relay chunks at `8` ($O(1)$ memory window of ~1 MB) to prevent socket buffer bloat.
- **Sliding-Window Rate Limiter (`Map<string, AttemptRecord>`):** $O(1)$ failure recording and lockout check per IP, with periodic $O(K)$ stale-record pruning.

---

## Verified Performance Benchmarks

> **Context:** All benchmarks were executed on **isolated local loopback (`127.0.0.1`)** on Windows 11 (AMD Ryzen 7 7735HS, 15.19 GB RAM, Node.js `v22.19.0`). Localhost relay numbers do not represent real-world internet or WebRTC P2P speeds. Full methodology and post-hardening re-runs are in [`docs/benchmarks/BENCHMARKS.md`](docs/benchmarks/BENCHMARKS.md).

| Benchmark | Workload | Measured Result |
| :--- | :--- | :--- |
| **1,000 MB E2EE Relay** | 8,000 × 128 KB chunks, `c=8`, SHA-256 verified | **8,952.59 ms** (**111.70 MB/s**), peak server heap **13.09 MB** (RSS **99.99 MB**) |
| **Pipeline Concurrency (`c=8` vs `c=1`)** | 100 MB encrypted relay (5 runs `c=8` vs 3 runs `c=1`) | **122.51 MB/s** vs **93.20 MB/s** (**+31.4% throughput**) |
| **Concurrent Relay Sessions** | 5 simultaneous rooms × 20 MB (100 MB total) | **974.85 ms** wall time (**102.58 MB/s** aggregate, 5/5 SHA-256 match) |
| **`RoomManager` Scaling** | 50,000 isolated `EphemeralRoom` objects in RAM | Created in **128.77 ms** (**37.96 MB** heap delta); OTP median lookup **0.0009 ms** |
| **Web Crypto `AES-256-GCM`** | 100 MB @ 128 KB chunks (5 runs) | Encrypt avg **614.59 MB/s**; Decrypt avg **410.44 MB/s** |

---

## Security Considerations

- **Implemented Controls:** Client-side `AES-256-GCM` chunk encryption, `ECDH P-256` / `#key=` / `PBKDF2` keying, strict 2-peer room ceiling, role-based Socket.IO room authorization (`getAuthorizedRoom`), IP & per-room 5-attempt rate limiters, Helmet CSP (`scriptSrc: ["'self'"]`), CORS origin whitelisting, and receiver filename sanitization.
- **Known Limitations & Threat Model:**
  - Manual OTP ECDH public keys are exchanged over the signaling server without out-of-band PKI signatures; peers should compare the displayed **SAS Security Code** to detect signaling MITM.
  - Community fallback TURN servers (`openrelay.metered.ca`) are public and rate-limited; configure private `TURN_URL` credentials in `.env` for production reliability.
  - Browser-side WebRTC/OPFS behavior is not covered by the Node.js CLI test suite.

---

## Installation & Local Development

### Prerequisites
- Node.js `>= 20` and npm

### Setup & Run
```bash
git clone https://github.com/Dipeshgkp/directtransfer.git
cd directtransfer

# Install root, client, and server dependencies
npm install

# Optional: copy environment template
cp .env.example .env

# Build sitemap, client SPA, and server TypeScript
npm run build

# Start production server (http://localhost:3001)
npm start
```

For development with hot reload:
```bash
npm run dev:server   # Terminal 1 (port 3001)
npm run dev:client   # Terminal 2 (Vite dev server on port 5173, proxies /socket.io)
```

---

## Testing

```bash
npm test             # Transfer, relay backpressure, rate limit & removed-chat regression (7/7)
npm run test:security # Security headers, 2-peer ceiling, lockout, relay caps, sanitization (24/24)
npm run test:authz   # Room role authorization, proxy spoofing, password/crypto regression (14/14)
npm run test:tools   # PDF Web Worker architecture, SHA-256 JPEG, non-expansion (18/18)
node server/test-crypto.js
```

---

## Project Structure

```text
directtransfer/
├── .github/workflows/ci.yml      # GitHub Actions build & test pipeline
├── client/                       # React + Vite + TypeScript frontend
│   ├── public/                   # Static assets, theme-init.js, pdf.worker.min.mjs
│   └── src/
│       ├── comp_clean/           # Active UI views, modals & primitives
│       ├── lib/                  # transferEngine.ts, crypto.ts, opfsStorage.ts, fileUtils.ts
│       └── tools/                # Registry & Web Worker PDF utilities
├── server/                       # Node.js + Express + Socket.IO backend
│   ├── src/                      # index.ts, roomManager.ts, rateLimiter.ts, types.ts
│   └── test-*.js                 # Automated integration, security, authz & PDF tests
├── docs/
│   ├── architecture/             # ARCHITECTURE.md
│   ├── benchmarks/               # BENCHMARKS.md & raw JSON results
│   └── ADDING_A_TOOL.md          # Developer guide for adding PDF tools
├── scripts/
│   ├── benchmarks/               # Reproducible local benchmark scripts
│   └── generate-sitemap.js       # Dynamic sitemap generator
├── .env.example                  # Documented environment variable template
├── Dockerfile                    # Multi-stage Node 20 Alpine build
└── package.json                  # Workspace scripts
```

---

## Author

**Dipesh Yadav**  
GitHub: https://github.com/Dipeshgkp  
LinkedIn: https://linkedin.com/in/dipesh-yadav-6712b3308
