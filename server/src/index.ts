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
import { FileMetaSummary } from './types.js';
import { AdminStore, ADMIN_VAULT_CODE, ADMIN_DROP_CODE } from './adminStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '../../client/dist');

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;

const app = express();
app.set('trust proxy', true);
app.use(helmet({
  contentSecurityPolicy: false, // Allow dev WebRTC/Vite if proxied
}));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE'],
}));
app.use(express.json());

const roomManager = new RoomManager();
const adminStore = new AdminStore();

// Health check and stats endpoint
app.get('/health', (_req, res) => {
  res.json({
    status: 'healthy',
    timestamp: Date.now(),
    stats: roomManager.getStats(),
  });
});

// Admin REST Endpoints
// Flow A: Drop note into vault (D1234D)
app.post('/api/admin/drop', (req, res) => {
  const { text, senderName, code } = req.body;
  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ success: false, error: 'Message text is required.' });
    return;
  }
  if (code && code.toUpperCase() !== ADMIN_DROP_CODE) {
    res.status(400).json({ success: false, error: 'Invalid drop code.' });
    return;
  }

  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket.remoteAddress;
  const userAgent = req.headers['user-agent'];
  const saved = adminStore.saveMessage(text, senderName, clientIp, userAgent);

  res.json({
    success: true,
    message: 'Message delivered to Inbox Vault.',
    id: saved.id,
  });
});

// Flow B: View stored notes (Y1234Y)
app.post('/api/admin/vault', (req, res) => {
  const { authCode } = req.body;
  if (authCode !== ADMIN_VAULT_CODE) {
    res.status(403).json({ success: false, error: 'Unauthorized: Invalid Admin Vault Code.' });
    return;
  }
  const messages = adminStore.getMessages(authCode);
  res.json({
    success: true,
    messages,
  });
});

// Flow B: Delete specific note (Y1234Y)
app.post('/api/admin/vault/delete', (req, res) => {
  const { authCode, id } = req.body;
  if (authCode !== ADMIN_VAULT_CODE) {
    res.status(403).json({ success: false, error: 'Unauthorized.' });
    return;
  }
  const deleted = adminStore.deleteMessage(authCode, id);
  res.json({ success: deleted });
});

// Flow B: Clear all notes (Y1234Y)
app.post('/api/admin/vault/clear', (req, res) => {
  const { authCode } = req.body;
  if (authCode !== ADMIN_VAULT_CODE) {
    res.status(403).json({ success: false, error: 'Unauthorized.' });
    return;
  }
  const cleared = adminStore.clearAll(authCode);
  res.json({ success: cleared });
});

// Serve compiled frontend assets if available
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/socket.io') || req.path.startsWith('/health') || req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 10 * 1024 * 1024, // 10MB chunk max ceiling (standard is 64KB)
});

roomManager.setSocketServer(io);

// Rate limiter for OTP attempts (max 5 failed attempts per min per IP)
const otpRateLimiter = new RateLimiter(5, 60 * 1000, 60 * 1000);

function getClientIp(socket: Socket): string {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return socket.handshake.address || socket.id;
}

io.on('connection', (socket: Socket) => {
  const clientIp = getClientIp(socket);

  // 1. Sender registers ephemeral room
  socket.on('create-room', (
    data: { senderPublicKey?: string; filesMeta?: FileMetaSummary[] },
    callback?: (res: { success: boolean; roomId?: string; otp?: string; expiresAt?: number; error?: string }) => void
  ) => {
    try {
      const room = roomManager.createRoom(socket.id, data.senderPublicKey, data.filesMeta);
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
    callback?: (res: { success: boolean; roomId?: string; filesMeta?: FileMetaSummary[]; senderPublicKey?: string; expiresAt?: number; chatMessages?: any[]; error?: string }) => void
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

      const upperOtp = data.otp.trim().toUpperCase();
      if (upperOtp === ADMIN_DROP_CODE) {
        if (callback) {
          callback({
            success: false,
            error: 'DROP_CODE_TRIGGER',
          });
        }
        return;
      }
      if (upperOtp === ADMIN_VAULT_CODE) {
        if (callback) {
          callback({
            success: false,
            error: 'VAULT_CODE_TRIGGER',
          });
        }
        return;
      }

      const rateCheck = otpRateLimiter.isBlocked(clientIp);
      if (rateCheck.blocked) {
        if (callback) {
          callback({
            success: false,
            error: `Too many failed attempts. Please wait ${rateCheck.retryAfterSec} seconds.`,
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
  socket.on('switch-to-relay', (data: { roomId: string; reason?: string }) => {
    const room = roomManager.getRoomById(data.roomId);
    if (room) {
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
    if (room && room.receiverSocketId) {
      io.to(room.receiverSocketId).emit('relay-meta', data);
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

  // 9. Socket Relay Path: EOF
  socket.on('relay-eof', (data: { roomId: string }) => {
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

  // 12. Secret Admin Vault Socket Handlers
  socket.on('admin:drop-message', (
    data: { text: string; senderName?: string; code?: string },
    callback?: (res: { success: boolean; message?: string; id?: string; error?: string }) => void
  ) => {
    try {
      if (!data || !data.text || !data.text.trim()) {
        callback?.({ success: false, error: 'Message text cannot be empty.' });
        return;
      }
      const userAgent = socket.handshake.headers['user-agent'];
      const saved = adminStore.saveMessage(data.text, data.senderName, clientIp, userAgent);
      callback?.({
        success: true,
        message: 'Message delivered to Inbox Vault.',
        id: saved.id,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save message';
      callback?.({ success: false, error: msg });
    }
  });

  socket.on('admin:get-messages', (
    data: { authCode: string },
    callback?: (res: { success: boolean; messages?: any[]; error?: string }) => void
  ) => {
    try {
      if (!data || data.authCode !== ADMIN_VAULT_CODE) {
        callback?.({ success: false, error: 'Unauthorized: Invalid Admin Vault Code' });
        return;
      }
      const messages = adminStore.getMessages(data.authCode);
      callback?.({ success: true, messages: messages || [] });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch messages';
      callback?.({ success: false, error: msg });
    }
  });

  socket.on('admin:delete-message', (
    data: { authCode: string; id: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => {
    try {
      if (!data || data.authCode !== ADMIN_VAULT_CODE) {
        callback?.({ success: false, error: 'Unauthorized' });
        return;
      }
      const success = adminStore.deleteMessage(data.authCode, data.id);
      callback?.({ success });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete message';
      callback?.({ success: false, error: msg });
    }
  });

  socket.on('admin:clear-all', (
    data: { authCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => {
    try {
      if (!data || data.authCode !== ADMIN_VAULT_CODE) {
        callback?.({ success: false, error: 'Unauthorized' });
        return;
      }
      const success = adminStore.clearAll(data.authCode);
      callback?.({ success });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to clear messages';
      callback?.({ success: false, error: msg });
    }
  });

  // Disconnect handler
  socket.on('disconnect', () => {
    roomManager.handleSocketDisconnect(socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`[DropBeam] Signaling & Relay server running on http://localhost:${PORT}`);
});
