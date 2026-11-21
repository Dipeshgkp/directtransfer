import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server, Socket } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import { RoomManager } from './roomManager.js';
import { RateLimiter } from './rateLimiter.js';
import { FileMetaSummary, JoinRoomResponse } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '../../client/dist');

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;

const app = express();
app.set('trust proxy', true);

// S3: Production HTTPS redirection
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    if (req.headers['x-forwarded-proto'] && req.headers['x-forwarded-proto'] !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

// Comprehensive Security Headers (S5 & S3)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        workerSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'ws:', 'wss:', 'https://*.metered.ca'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: process.env.NODE_ENV === 'production' ? {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    } : false,
    referrerPolicy: { policy: 'no-referrer' },
  })
);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  next();
});

// Automatic 301 Permanent Redirect: Forward all legacy DropBeam traffic to new DirectTransfer deployment
app.use((req, res, next) => {
  const host = (req.headers.host || '').toLowerCase();
  if (host.includes('dropbeam') && req.path !== '/sleepnot-verify') {
    const targetUrl = `https://direct-transfer.onrender.com${req.originalUrl || req.url}`;
    return res.redirect(301, targetUrl);
  }
  next();
});

// S7 Item 5: RFC 9116 Compliant Security.txt
app.get(['/.well-known/security.txt', '/security.txt'], (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(
    `Contact: mailto:security@directtransfer.in\n` +
    `Contact: https://directtransfer.in/security\n` +
    `Expires: 2027-12-31T23:59:59.000Z\n` +
    `Preferred-Languages: en\n` +
    `Canonical: https://directtransfer.in/.well-known/security.txt\n` +
    `Policy: https://directtransfer.in/security\n`
  );
});

// Production allowed origins validation supporting custom domain, Render deployments, and local testing
function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true; // Allow same-origin requests, curl, internal checks
  if (process.env.NODE_ENV !== 'production') return true;

  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();

    // 1. DirectTransfer production domains & subdomains
    if (hostname === 'directtransfer.in' || hostname.endsWith('.directtransfer.in')) {
      return true;
    }

    // 2. Render cloud deployments (*.onrender.com)
    if (hostname === 'onrender.com' || hostname.endsWith('.onrender.com')) {
      return true;
    }

    // 3. Localhost & development loopbacks
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0'
    ) {
      return true;
    }

    // 4. Render auto-injected environment variable RENDER_EXTERNAL_URL
    if (process.env.RENDER_EXTERNAL_URL) {
      try {
        const renderHost = new URL(process.env.RENDER_EXTERNAL_URL).hostname.toLowerCase();
        if (hostname === renderHost) return true;
      } catch {}
    }

    // 5. Explicit user-configured custom origins (comma-separated)
    if (process.env.ALLOWED_ORIGINS) {
      const allowedList = process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim().toLowerCase());
      if (allowedList.some((allowed) => allowed === origin.toLowerCase() || allowed === hostname)) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new Error('CORS not allowed for this origin'));
    }
  },
  methods: ['GET', 'POST', 'DELETE'],
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));

const roomManager = new RoomManager();
const otpRateLimiter = new RateLimiter(5, 60 * 1000, 60 * 1000);
const createRoomRateLimiter = new RateLimiter(20, 60 * 1000, 60 * 1000); // Max 20 rooms per minute per IP

// Dynamic STUN/TURN ICE Servers Endpoint
app.get('/api/ice-servers', (_req, res) => {
  const iceServers: any[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ];

  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL.split(',').map((u) => u.trim()),
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || '',
    });
  } else {
    // Community fallback TURN servers for NAT traversal behind symmetric NAT / mobile firewalls
    iceServers.push({
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    });
  }

  res.json({ iceServers });
});

// S11 & Item 1c: Minimal public /health returning strictly { status: 'ok' }
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Public ownership verification endpoint for Sleepnot
app.get('/sleepnot-verify', (_req, res) => {
  res.send('sleepnot_139f96c5563aaa01ced5d375826c621e');
});

// Serve compiled frontend assets if available
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/health') ||
      req.path.startsWith('/api') ||
      req.path.startsWith('/sleepnot-verify')
    ) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS not allowed for this origin'));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  maxHttpBufferSize: 10 * 1024 * 1024, // 10MB chunk max ceiling (standard is 64KB)
});

// S3 Item 2: Origin Header Validation on WebSocket Upgrade
io.use((socket, next) => {
  const origin = socket.handshake.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    return next(new Error(`Cross-Origin WebSocket connection rejected for origin: ${origin}`));
  }
  next();
});

roomManager.setSocketServer(io);

// S3 Item 3: Per-socket rate limiter to protect against flood attacks
const socketMessageCounts = new Map<string, { count: number; resetTime: number }>();

function getClientIp(socket: Socket): string {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return socket.handshake.address || socket.id;
}

io.on('connection', (socket: Socket) => {
  const clientIp = getClientIp(socket);

  // Guard against message flooding (max 60 signaling control messages / sec)
  socket.use(([event, ..._args], next) => {
    if (event === 'relay-chunk') return next(); // Data chunks have separate backpressure ack pipeline
    const now = Date.now();
    let record = socketMessageCounts.get(socket.id);
    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + 1000 };
      socketMessageCounts.set(socket.id, record);
    } else {
      record.count++;
      if (record.count > 60) {
        return next(new Error('Signaling rate limit exceeded'));
      }
    }
    next();
  });

  // 1. Sender registers ephemeral room
  socket.on('create-room', (
    data: {
      senderPublicKey?: string;
      filesMeta?: FileMetaSummary[];
      isPasswordProtected?: boolean;
      passwordMeta?: any;
      selfDestruct?: boolean;
    },
    callback?: (res: { success: boolean; roomId?: string; otp?: string; expiresAt?: number; error?: string }) => void
  ) => {
    try {
      const rateCheck = createRoomRateLimiter.isBlocked(clientIp);
      if (rateCheck.blocked) {
        if (callback) {
          callback({
            success: false,
            error: `Rate limit exceeded: too many rooms created. Please wait ${rateCheck.retryAfterSec}s.`,
          });
        }
        return;
      }
      createRoomRateLimiter.recordFailure(clientIp);

      const room = roomManager.createRoom(
        socket.id,
        data.senderPublicKey,
        data.filesMeta,
        {
          isPasswordProtected: data.isPasswordProtected,
          passwordMeta: data.passwordMeta,
          selfDestruct: data.selfDestruct,
        }
      );
      socket.join(room.roomId);

      if (callback) {
        callback({
          success: true,
          roomId: room.roomId,
          otp: room.otp,
          expiresAt: room.expiresAt,
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create room';
      if (callback) callback({ success: false, error: message });
    }
  });

  // 2. Receiver joins room via 6-digit OTP
  socket.on('join-room', (
    data: { otp: string; receiverPublicKey?: string; hasKeyFromHash?: boolean },
    callback?: (res: JoinRoomResponse) => void
  ) => {
    try {
      if (!data || !data.otp || typeof data.otp !== 'string') {
        if (callback) {
          callback({
            success: false,
            error: 'Please enter a valid 6-character code.',
          });
        }
        return;
      }

      const rateCheck = otpRateLimiter.isBlocked(clientIp);
      if (rateCheck.blocked) {
        if (callback) {
          callback({
            success: false,
            error: `Too many failed attempts. Locked out for ${rateCheck.retryAfterSec} seconds.`,
          });
        }
        return;
      }

      const room = roomManager.joinRoom(data.otp, socket.id, data.receiverPublicKey);
      if (!room) {
        const failInfo = otpRateLimiter.recordFailure(clientIp);
        if (failInfo.blocked) {
          if (callback) {
            callback({
              success: false,
              error: `Too many failed attempts. Locked out for ${failInfo.retryAfterSec} seconds.`,
            });
          }
        } else {
          if (callback) {
            callback({
              success: false,
              error: `Invalid or expired 6-digit code. ${failInfo.remainingAttempts} attempts remaining.`,
            });
          }
        }
        return;
      }

      // Success: reset rate limit attempts for this IP
      otpRateLimiter.reset(clientIp);
      socket.join(room.roomId);

      // Notify receiver
      if (callback) {
        callback({
          success: true,
          roomId: room.roomId,
          filesMeta: room.filesMeta,
          senderPublicKey: room.senderPublicKey,
          expiresAt: room.expiresAt,
          chatMessages: room.chatMessages,
          isPasswordProtected: room.isPasswordProtected,
          passwordMeta: room.passwordMeta,
          selfDestruct: room.selfDestruct,
        });
      }

      // Notify sender that receiver has arrived
      io.to(room.senderSocketId).emit('room-joined', {
        roomId: room.roomId,
        receiverSocketId: socket.id,
        receiverPublicKey: data.receiverPublicKey,
        hasKeyFromHash: !!(data as any).hasKeyFromHash,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Join room failed';
      if (callback) callback({ success: false, error: message });
    }
  });

  // Client confirms receipt / download completion (for self-destruct triggers)
  socket.on('confirm-receipt', (data: { roomId: string }) => {
    if (!data || !data.roomId) return;
    const room = roomManager.getRoomById(data.roomId);
    if (!room) return;
    if (room.selfDestruct) {
      io.to(room.roomId).emit('self-destructed', { roomId: room.roomId });
      roomManager.destroyRoom(room.roomId, 'completed');
    }
  });

  // WebRTC Signaling: Receiver ready for negotiation
  socket.on('receiver-ready', (data: { roomId: string }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (room && room.senderSocketId) {
      io.to(room.senderSocketId).emit('receiver-ready', data);
    }
  });

  // 3. WebRTC Signaling: Offer
  socket.on('signal-offer', (data: { roomId: string; sdp: RTCSessionDescriptionInit }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (room && room.receiverSocketId) {
      io.to(room.receiverSocketId).emit('signal-offer', { sdp: data.sdp });
    }
  });

  // 4. WebRTC Signaling: Answer
  socket.on('signal-answer', (data: { roomId: string; sdp: RTCSessionDescriptionInit }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (room && room.senderSocketId) {
      io.to(room.senderSocketId).emit('signal-answer', { sdp: data.sdp });
    }
  });

  // 5. WebRTC Signaling: ICE Candidate
  socket.on('signal-ice-candidate', (data: { roomId: string; candidate: RTCIceCandidateInit }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (!room) return;

    if (socket.id === room.senderSocketId && room.receiverSocketId) {
      io.to(room.receiverSocketId).emit('signal-ice-candidate', { candidate: data.candidate });
    } else if (socket.id === room.receiverSocketId) {
      io.to(room.senderSocketId).emit('signal-ice-candidate', { candidate: data.candidate });
    }
  });

  // 6. Switch transport mode (fallback from WebRTC to Socket Relay)
  socket.on('switch-to-relay', (data: { roomId: string; reason?: string; declaredBytes?: number }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (room) {
      const relayCheck = roomManager.canStartRelay(room.roomId, data.declaredBytes);
      if (!relayCheck.allowed) {
        io.to(room.roomId).emit('transfer-error', {
          roomId: room.roomId,
          error: relayCheck.error,
        });
        return;
      }
      roomManager.setTransportMode(room.roomId, 'relay');
      io.to(room.roomId).emit('transport-mode-switched', {
        mode: 'relay',
        reason: data.reason || 'WebRTC timeout / NAT fallback',
      });
    }
  });

  // 7. Socket Relay Path: File Metadata
  socket.on('relay-meta', (data: { roomId: string; files: FileMetaSummary[]; iv?: string }) => {
    roomManager.touchRoomActivity(data.roomId);
    const room = roomManager.getRoomById(data.roomId);
    if (room) {
      const totalBytes = (data.files || []).reduce((acc, f) => acc + (f.size || 0), 0);
      const relayCheck = roomManager.canStartRelay(room.roomId, totalBytes);
      if (!relayCheck.allowed) {
        io.to(room.roomId).emit('transfer-error', {
          roomId: room.roomId,
          error: relayCheck.error,
        });
        roomManager.destroyRoom(room.roomId, 'cancelled');
        return;
      }
      if (room.receiverSocketId) {
        io.to(room.receiverSocketId).emit('relay-meta', data);
      }
    }
  });

  // 8. Socket Relay Path: Binary Chunks (RAM Pipe with Ack Backpressure)
  // Zero disk persistence: forwarded directly to recipient in RAM!
  socket.on('relay-chunk', (
    data: {
      roomId: string;
      fileIndex: number;
      chunkIndex: number;
      totalChunks: number;
      encryptedData: ArrayBuffer | Buffer;
      iv?: string; // initialization vector if encrypted per chunk
    },
    ack?: () => void
  ) => {
    if (data.encryptedData) {
      const bytes = (data.encryptedData as Buffer).byteLength || (data.encryptedData as ArrayBuffer).byteLength || 0;
      // DoS guard: reject packets exceeding 2MB chunk cap
      if (bytes > 2 * 1024 * 1024) {
        if (ack) ack();
        return;
      }
      const relayChunkCheck = roomManager.recordRelayedChunk(data.roomId, bytes);
      if (!relayChunkCheck.allowed) {
        io.to(data.roomId).emit('transfer-error', {
          roomId: data.roomId,
          error: relayChunkCheck.error,
        });
        roomManager.destroyRoom(data.roomId, 'cancelled');
        if (ack) ack();
        return;
      }
    }
    if (data.chunkIndex % 100 === 0) {
      roomManager.touchRoomActivity(data.roomId);
    }
    const room = roomManager.getRoomById(data.roomId);
    if (room && room.receiverSocketId) {
      io.to(room.receiverSocketId).emit('relay-chunk', data);
    }
    // Call ack immediately to release backpressure buffer on sender
    if (ack) {
      ack();
    }
  });

  // Cancel transfer (either sender or receiver aborts)
  socket.on('cancel-transfer', (data: { roomId: string; reason?: string }) => {
    if (!data || !data.roomId) return;
    io.to(data.roomId).emit('transfer-cancelled', {
      roomId: data.roomId,
      reason: data.reason || 'Transfer was cancelled by peer',
    });
    roomManager.destroyRoom(data.roomId, 'cancelled');
  });

  // S1 Item 3: Per-room failed attempt counter (destroys room after 5 failed attempts from any IP)
  socket.on('failed-room-attempt', (data: { roomId: string }) => {
    if (!data || !data.roomId) return;
    const result = roomManager.recordFailedAttempt(data.roomId);
    if (result.destroyed) {
      io.to(data.roomId).emit('room-destroyed', {
        roomId: data.roomId,
        reason: 'Room destroyed: 5 failed authentication attempts exceeded.',
      });
    }
  });

  // 9. Socket Relay Path: EOF
  socket.on('relay-eof', (data: { roomId: string }) => {
    roomManager.recordTransferCompleted();
    const room = roomManager.getRoomById(data.roomId);
    if (room && room.receiverSocketId) {
      io.to(room.receiverSocketId).emit('relay-eof', data);
    }
  });

  // 10. Chat Message Relay
  socket.on('chat-message', (data: { roomId: string; message: unknown }) => {
    if (!data || !data.roomId || !data.message) return;
    roomManager.addChatMessage(data.roomId, data.message);
    socket.to(data.roomId).emit('chat-message', data.message);
  });

  // 11. Active Transfer Heartbeat (extends room TTL adaptively based on remaining ETA)
  socket.on('transfer-heartbeat', (data: { roomId: string; percent?: number; etaSeconds?: number }) => {
    if (data && data.roomId) {
      roomManager.touchRoomActivity(data.roomId, data.etaSeconds);
    }
  });

  // 12. Transfer finished / mark completed (keeps room alive until timeout/disconnect)
  socket.on('transfer-finished', (data: { roomId: string }) => {
    roomManager.markCompleted(data.roomId);
  });

  // Disconnect handler
  socket.on('disconnect', () => {
    socketMessageCounts.delete(socket.id);
    roomManager.handleSocketDisconnect(socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`[DirectTransfer] Signaling & Relay server running on http://localhost:${PORT}`);
});
