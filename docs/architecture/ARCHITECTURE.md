# DirectTransfer — System Architecture

## 1. High-Level Architecture

DirectTransfer is a single-service TypeScript monorepo (`client/` + `server/`) designed for ephemeral, end-to-end encrypted peer-to-peer (P2P) file transfers and 100% client-side PDF processing.

In production (`Dockerfile`), Express (`server/src/index.ts`) serves the compiled React SPA (`client/dist/`) alongside HTTP utility routes and a Socket.IO signaling + in-memory WebSocket relay server.

```mermaid
flowchart LR
    subgraph Sender["Sender Browser (React + Web Crypto + Web Workers)"]
        SV["SenderView.tsx"]
        TE_S["TransferEngine"]
        CR_S["Web Crypto (ECDH P-256 / AES-256-GCM / PBKDF2)"]
        PW["PDF Web Workers (pdf-lib / pdfjs-dist)"]
        SV --> TE_S
        TE_S --> CR_S
        SV --> PW
    end

    subgraph Server["Node.js Backend (Express + Socket.IO)"]
        EXP["Express HTTP + Helmet + CORS + Redirect"]
        SIO["Socket.IO Signaling & RAM Pipe"]
        RM["RoomManager (In-Memory Maps/Sets)"]
        RL["RateLimiter (IP Lockout Maps)"]
        EXP --> SIO
        SIO --> RM
        SIO --> RL
    end

    subgraph Receiver["Receiver Browser (React + Web Crypto + OPFS)"]
        RV["ReceiverView.tsx"]
        TE_R["TransferEngine"]
        CR_R["Web Crypto (ECDH P-256 / AES-256-GCM / PBKDF2)"]
        OPFS["OpfsStorage (Sandboxed Disk) / RAM Fallback"]
        RV --> TE_R
        TE_R --> CR_R
        TE_R --> OPFS
    end

    TE_S <-->|"1. Signaling (create-room, SDP, ICE) & Fallback Relay"| SIO
    SIO <-->|"2. Signaling (join-room, SDP, ICE) & Fallback Relay"| TE_R
    TE_S <==>|"3. Primary: Encrypted WebRTC RTCDataChannel (64 KB Chunks)"| TE_R
```

---

## 2. Component Responsibilities

| Component | File | Responsibility |
| :--- | :--- | :--- |
| **HTTP & Socket Server** | `server/src/index.ts` | Helmet CSP (`scriptSrc: ["'self'"]`), CORS origin validation, `TRUST_PROXY_HOPS` IP extraction, HTTP routes, Socket.IO upgrade origin checks, per-socket 60 msg/s flood throttling, and role-based room authorization (`getAuthorizedRoom`). |
| **RoomManager** | `server/src/roomManager.ts` | Ephemeral room lifecycle in RAM (`roomsById`, `roomsByOtp`, `socketToRoom`), CSPRNG 6-digit OTP generation, 15m base TTL with adaptive ETA extension up to 2h, 5-attempt room self-destruct, and relay byte/concurrency caps. |
| **RateLimiter** | `server/src/rateLimiter.ts` | Sliding-window IP rate limiting (`otpRateLimiter`: 5 failures/60s → 60s lockout; `createRoomRateLimiter`: 20 rooms/60s). |
| **TransferEngine** | `client/src/lib/transferEngine.ts` | Transport state machine: ECDH key agreement, `RTCPeerConnection` + `RTCDataChannel`, 5s ICE timeout fallback to Socket.IO relay, chunking, backpressure, decryption, size-overflow guard, and OPFS streaming. |
| **Web Crypto Facade** | `client/src/lib/crypto.ts` | `AES-256-GCM` chunk encryption/decryption (`[12B IV][Ciphertext + 16B Tag]`), `ECDH P-256` key derivation, `PBKDF2` (100k SHA-256 iterations), and Short Authentication String (SAS) fingerprinting. |
| **OPFS Storage** | `client/src/lib/opfsStorage.ts` | Streams incoming chunks directly to `navigator.storage.getDirectory()` via `FileSystemWritableFileStream.seek()` + `write()` to avoid tab RAM exhaustion on multi-GB downloads. |
| **File Safety Utilities** | `client/src/lib/fileUtils.ts` | `sanitizeFilename()` (strips `../`, null bytes, Unicode RLO `\u202E`, Windows reserved names), `checkFileSafety()` (flags executables & double extensions), and `JSZip` bundling. |
| **PDF Tool Registry & Workers** | `client/src/tools/` | Lazy-loaded `compress-pdf`, `image-to-pdf`, and `pdf-to-jpg` running in dedicated Web Workers. |

---

## 3. Room Creation, Pairing & Key Exchange Flows

```mermaid
sequenceDiagram
    participant S as Sender Browser
    participant B as Backend (Express + Socket.IO)
    participant R as Receiver Browser

    S->>S: Generate AES-256-GCM key & ECDH P-256 keypair
    S->>B: emit("create-room", { senderPublicKey, filesMeta, passwordMeta? })
    B->>B: Rate-limit check -> UUID + CSPRNG 6-digit OTP -> Store in Maps
    B-->>S: { success: true, roomId, otp, expiresAt }
    Note over S: Displays 6-digit OTP and QR (?code=OTP#key=RAW_KEY)

    R->>R: Generate ECDH P-256 keypair (or import #key= from URL hash)
    R->>B: emit("join-room", { otp, receiverPublicKey, hasKeyFromHash })
    B->>B: Verify status === "waiting" (strict 2-peer ceiling), set "connected"
    B-->>R: { roomId, filesMeta, senderPublicKey, passwordMeta? }
    B-->>S: emit("room-joined", { receiverPublicKey, hasKeyFromHash })
    Note over S,R: Both derive shared AES-256-GCM key (ECDH or PBKDF2 unlock) + SAS
```

### Security Note on Key Exchange & Threat Model
- **QR Code Link Flow:** The raw AES-256-GCM key is placed in the URL hash fragment (`#key=...`), which browsers do not send in HTTP requests, and `App.tsx` strips it from browser history via `window.history.replaceState()`.
- **Manual OTP Flow:** Both peers exchange ECDH P-256 SPKI public keys over the signaling server and compute the shared AES-256-GCM key locally. Because public keys are not signed by an out-of-band PKI, the signaling server is trusted not to perform a man-in-the-middle (MITM) substitution unless both peers visually compare the **SAS Security Code** (`generateVerificationSas(roomId + otp)`).

---

## 4. WebRTC P2P vs. WebSocket Relay Fallback

1. **Primary Path (WebRTC DataChannel):**
   - Receiver emits `receiver-ready` after clicking **Accept & Download**.
   - Sender creates an ordered `RTCDataChannel` (`directtransfer-transfer`) with `bufferedAmountLowThreshold = 256 KB`, creates an SDP offer (`signal-offer`), and exchanges ICE candidates (`signal-ice-candidate`) using STUN (`stun.l.google.com:19302`, `stun.cloudflare.com:3478`) and configured/fallback TURN servers.
   - Sender slices files into **64 KB** chunks, encrypts each with AES-256-GCM (fresh 12-byte random IV), prepends an **8-byte big-endian header** (`Uint32 fileIndex`, `Uint32 chunkIndex`), and pauses via `waitForDataChannelBuffer()` whenever `bufferedAmount > 256 KB`.
2. **Automatic Fallback (5,000 ms Timeout or ICE Failure):**
   - If `mode !== 'p2p'` after `WEBRTC_TIMEOUT_MS = 5000` (or `iceConnectionState` enters `failed`/`disconnected`), `fallbackToRelay()` closes the `RTCPeerConnection` and emits `switch-to-relay`.
   - Server verifies `RoomManager.canStartRelay()` (`<= 1 GB` per room, `<= 10` concurrent relays, `<= 5 GB` global active relay pool).
   - Sender streams **128 KB** encrypted chunks via `relay-chunk` with a bounded **8-in-flight `Promise.race` pipeline** (`PIPELINE_CONCURRENCY = 8`) paced by server `ack` callbacks.
   - The server forwards each chunk buffer directly to `room.receiverSocketId` in RAM without writing to disk.

---

## 5. Room Lifecycle, Error Handling & Resource Cleanup

- **Authorization:** Every room-scoped Socket.IO event passes through `getAuthorizedRoom(roomId, socket.id, requiredRole)` in `server/src/index.ts`, enforcing strict `sender`, `receiver`, or `participant` membership.
- **Expiration & Cleanup:** `RoomManager` checks `Date.now() > room.expiresAt` lazily on reads and runs a `setInterval` sweep (`purgeExpiredRooms()`) every 30 seconds. Active transfers (`status === 'transferring'`) are protected by adaptive `transfer-heartbeat` extensions up to `MAX_SESSION_MS = 2 hours`.
- **Disconnect & Self-Destruct:** On socket disconnect (`handleSocketDisconnect`) or `confirm-receipt` with `selfDestruct: true`, `destroyRoom()` clears all Maps/Sets (`roomsById`, `roomsByOtp`, `socketToRoom`, `activeRelayRooms`, `roomRelayedBytes`) and notifies the peer.
- **Client Cleanup:** `TransferEngine.destroy()` closes DataChannels/PeerConnections, clears `receivedFileChunks`, and calls `opfsStorage.cleanup()` to delete temporary OPFS files.

---

## 6. Single-Instance Limitations & Scaling Approaches

- **Current Limitation:** `RoomManager` and `RateLimiter` store state in single-process Node.js memory. Running multiple replicas behind a load balancer without sticky sessions and shared state would cause `join-room` lookups and rate limits to fail across instances.
- **Path to Horizontal Scale (Future):** Externalize room metadata and rate-limiter counters to Redis (`SETEX` + atomic Lua scripts), attach `@socket.io/redis-adapter` for cross-node signaling, and isolate heavy WebSocket relays onto dedicated autoscaling worker nodes.
