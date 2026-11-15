# DropBeam — Zero-Login Ephemeral File Transfer Web App

> **Instant, zero-login, end-to-end encrypted file transfers between mobile phones and public or college computers.**

Built for university environments, public libraries, and print shops where students need to transfer files (PDFs, DOCX, ZIPs, images, videos) to shared desktop workstations without exposing personal accounts (WhatsApp Web, personal Gmail, Google Drive, Telegram).

---

## Architecture Overview

DropBeam implements a resilient **Hybrid WebRTC + E2EE Socket Relay** architecture designed specifically for college Wi-Fi networks where strict symmetric NATs and firewalls frequently block peer-to-peer UDP traffic.

```
                          ┌────────────────────────────────┐
                          │   Signaling & Relay Server     │
                          │      (Node.js + Socket.io)     │
                          │   • Ephemeral Room Manager     │
                          │   • Brute-Force Rate Limiter   │
                          │   • Zero-Disk Memory Pipe      │
                          └───────▲────────────────▲───────┘
                                  │                │
                     Room Register│                │Room Join (OTP)
                       ICE Signals│                │ICE Signals
                                  │                │
            ┌─────────────────────┴──┐          ┌──┴─────────────────────┐
            │   Mobile Sender        │          │   Desktop Receiver     │
            │   (React + Web Crypto) │          │   (React + Web Crypto) │
            └───────────▲────────────┘          └────────────▲───────────┘
                        │                                    │
                        │   Primary: Direct WebRTC P2P       │
                        │   (DataChannel, 64KB Chunks, STUN) │
                        └────────────────────────────────────┘
                        
               (If WebRTC fails or times out after 3.5s)
                        ▼                                    ▼
                        ┌────────────────────────────────────┐
                        │   Fallback: E2EE Socket Relay      │
                        │   (AES-256-GCM RAM Pipe with Ack)  │
                        └────────────────────────────────────┘
```

---

## Key Features & Security Specifications

### 1. Zero-Friction User Flow
- **Sender Mode (Mobile):** Tap or drop files (up to 500 MB total, `*/*` MIME types). Automatically generates a collision-free 6-digit OTP and scannable QR code.
- **Receiver Mode (Desktop):** Scan QR code or enter the 6-digit OTP code with automatic input advance. File transfers begin immediately.
- **Auto-Download & ZIP Bundler:** Individual files can be auto-downloaded upon arrival, or bundled into a single ZIP archive via `jszip`.

### 2. End-to-End Encryption (E2EE) & Zero-Knowledge
- **AES-GCM 256-bit Keying:** Generated using the native browser Web Crypto API (`window.crypto.subtle`).
- **Zero-Knowledge Key Delivery:**
  - **QR Code Flow:** The symmetric key is passed inside the URL hash fragment (`https://host/?code=123456#key=...`). As per RFC 3986, hash fragments are strictly client-side and **never transmitted over HTTP or seen by the server**.
  - **Manual OTP Flow:** When the user enters the 6-digit OTP manually, an **ECDH (P-256)** key exchange executes over signaling. The shared AES-256-GCM key is derived via ECDH without ever revealing the key to the server.
- **Zero Disk Persistence:** The server never writes chunks to the filesystem (`fs`). All relay traffic is forwarded strictly in-memory between peer sockets with acknowledgment backpressure.

### 3. College Network Resilience & Automatic Downgrade
- Tries primary direct WebRTC DataChannel via Google STUN servers (`stun:stun.l.google.com:19302`).
- If WebRTC ICE negotiation does not connect within **3.5 seconds** (typical under strict university campus firewalls/symmetric NATs), DropBeam seamlessly and automatically downgrades to the E2EE Socket Relay without user intervention.

### 4. Backpressure Flow Control
- **WebRTC Path:** Monitored via `bufferedAmountLowThreshold` (256 KB) and `onbufferedamountlow` to stream files safely without memory leaks on mobile browsers.
- **Relay Path:** Binary chunks (64 KB) use Socket.io acknowledgment (`ack`) callbacks, ensuring sender memory buffers do not bloat when streaming large files (200MB+).

### 5. Security Hardening
- **Collision-Free OTP:** Cryptographically generated via `crypto.randomInt(100000, 1000000)`.
- **Anti-Brute-Force Rate Limiting:** Limits `join-room` attempts per IP/socket (max 5 failed OTP attempts per minute, triggers temporary 60-second lockout).
- **10-Minute Ephemeral TTL:** Background interval cleans up rooms older than 10 minutes and notifies connected peers.
- **Client Filename Sanitization:** Sanitizes all incoming filenames to strip path traversal (`../`, `..\`), null bytes, control characters, and reserved Windows device names (`CON`, `PRN`, `AUX`, `NUL`).

---

## Directory Structure

```text
dropbeam/
├── package.json              # Root build, dev & verification scripts
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── test-transfer.js      # Automated E2E test suite
│   └── src/
│       ├── index.ts          # Express + Socket.io server entry point & static host
│       ├── roomManager.ts    # Ephemeral room store, collision-free OTP, TTL cleanup
│       ├── rateLimiter.ts    # Anti-brute-force OTP verification limiter
│       └── types.ts          # Shared signaling & protocol types
└── client/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx           # Layout, Mobile/Desktop mode switcher, URL hash parser
        ├── components/
        │   ├── SenderView.tsx    # Drag-drop zone, QR + OTP display, progress UI
        │   ├── ReceiverView.tsx        # 6-character OTP input boxes, progress, ZIP bundling
        │   ├── StatusBadge.tsx         # Connection mode (P2P vs Relay) & 10m TTL timer
        │   ├── ChatPanel.tsx           # Ephemeral E2EE real-time chat with print snippets
        │   ├── NoteDropComposer.tsx    # Secret Inbox Note composer (D1234D)
        │   └── AdminVaultDashboard.tsx # Hidden Admin Vault inbox management (Y1234Y)
        ├── lib/
        │   ├── crypto.ts               # Web Crypto API (AES-GCM encrypt/decrypt & ECDH)
        │   ├── transferEngine.ts       # Hybrid WebRTC DataChannel + Socket Relay state machine
        │   └── fileUtils.ts            # Chunking, reassembly, ZIP bundling, filename sanitizer
        └── types.ts
```

---

## Secret Admin Codes & Features

- **Direct Text Beam (No files needed):** Users can start a communication-only session to beam URLs, roll numbers, or print instructions in real time.
- **Inbox Note Drop Code (`D1234D`):** Entering `D1234D` in the code boxes allows any user to drop a persistent plain-text note directly into the admin inbox.
- **Hidden Admin Vault (`Y1234Y`):** Entering `Y1234Y` in the code boxes opens the secret Admin Vault Dashboard to review, copy, and manage all dropped messages. No login buttons or settings links exist on the public UI.

---

## Cloud Deployment Guide

### Option A: Deploy to Render (Recommended Free/Easy)

1. Fork or push this repository to your GitHub account: `https://github.com/Dipeshgkp/DropBeam`.
2. Log in to [Render Dashboard](https://dashboard.render.com/) and click **New +** -> **Web Service**.
3. Select your `DropBeam` GitHub repository.
4. Configure the settings:
   - **Environment:** `Node`
   - **Branch:** `main`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
5. Click **Deploy Web Service**. Render will build the React SPA, compile the TypeScript server, and host both under a free HTTPS URL with full WebSocket/WebRTC support!

### Option B: Deploy to Railway

1. Go to [Railway.app](https://railway.app/) and click **New Project** -> **Deploy from GitHub repo**.
2. Select `Dipeshgkp/DropBeam`.
3. Railway automatically detects the root `Dockerfile` or Node environment:
   - Build: `npm run build`
   - Start: `npm start`
4. In **Settings**, generate a public domain (e.g. `dropbeam-production.up.railway.app`).

### Option C: Deploy with Docker

You can run the multi-stage production Docker container anywhere:

```bash
# Build the Docker image
docker build -t dropbeam .

# Run the container on port 3001
docker run -d -p 3001:3001 --name dropbeam dropbeam
```
Access at `http://localhost:3001`.

---

## Quickstart & Running Locally

### 1. Build Both Client & Server
```bash
npm run build
```

### 2. Start Unified Server
```bash
npm start
```
The application will be live at **`http://localhost:3001`**.

### 3. Run Development Mode
To run client with Vite HMR and server with TSX watch concurrently:
```bash
npm run dev:server   # In terminal 1 (Port 3001)
npm run dev:client   # In terminal 2 (Port 5173 with proxy to 3001)
```

### 4. Run Automated Verification Tests
```bash
npm test            # Tests P2P / Relay transfer & chat
npm run test:vault  # Tests Secret Drop (D1234D) & Admin Vault (Y1234Y)
```
