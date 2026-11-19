import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { EphemeralRoom, FileMetaSummary, PasswordProtectionMeta } from './types.js';

export class RoomManager {
  private roomsByOtp: Map<string, EphemeralRoom> = new Map();
  private roomsById: Map<string, EphemeralRoom> = new Map();
  private socketToRoom: Map<string, string> = new Map();
  private io?: Server;
  private cleanupTimer: NodeJS.Timeout;

  public totalRoomsCreated: number = 0;
  public totalTransfersCompleted: number = 0;
  public totalBytesRelayed: number = 0;
  public readonly startTime: number = Date.now();

  public static readonly TTL_MS = 15 * 60 * 1000; // 15 minutes base TTL
  public static readonly MAX_SESSION_MS = 120 * 60 * 1000; // 2 hours max lifetime for large beams (10GB)

  // S1 Item 3: Per-room failed attempt limit (destroys room after 5 failed attempts from any IP)
  public static readonly MAX_ROOM_FAILED_ATTEMPTS = 5;

  // S4 Item 4: Relay limits to protect server memory from exhaustion
  public static readonly MAX_RELAY_TRANSFER_BYTES = 1 * 1024 * 1024 * 1024; // 1 GB max file size on relay (vs 10 GB P2P)
  public static readonly MAX_ROOM_RELAY_BYTES = 1 * 1024 * 1024 * 1024; // 1 GB total relayed bytes per room
  public static readonly MAX_GLOBAL_RELAY_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB global active relay buffer
  public static readonly MAX_CONCURRENT_RELAYS = 10; // Max 10 simultaneous rooms using relay

  private activeRelayRooms: Set<string> = new Set();
  private roomRelayedBytes: Map<string, number> = new Map();
  private currentActiveRelayBytes: number = 0;

  constructor() {
    // Run cleanup interval every 30 seconds to purge expired rooms
    this.cleanupTimer = setInterval(() => {
      this.purgeExpiredRooms();
    }, 30 * 1000);
  }

  public setSocketServer(io: Server): void {
    this.io = io;
  }

  /**
   * Generates a collision-free 6-digit OTP using crypto.randomInt
   */
  private generateUniqueOtp(): string {
    let attempts = 0;
    while (attempts < 1000) {
      // 100000 to 999999 inclusive
      const otpNum = crypto.randomInt(100000, 1000000);
      const otp = otpNum.toString();
      if (!this.roomsByOtp.has(otp)) {
        return otp;
      }
      attempts++;
    }
    throw new Error('Unable to generate unique OTP due to collision exhaustion');
  }

  /**
   * Creates an ephemeral room for a sender
   */
  public createRoom(
    senderSocketId: string,
    senderPublicKey?: string,
    filesMeta?: FileMetaSummary[],
    options?: {
      isPasswordProtected?: boolean;
      passwordMeta?: PasswordProtectionMeta;
      selfDestruct?: boolean;
    }
  ): EphemeralRoom {
    // Clean up any existing room owned by this socket first
    this.handleSocketDisconnect(senderSocketId);

    const roomId = crypto.randomUUID();
    const otp = this.generateUniqueOtp();
    const now = Date.now();

    const room: EphemeralRoom = {
      roomId,
      otp,
      senderSocketId,
      senderPublicKey,
      filesMeta,
      createdAt: now,
      expiresAt: now + RoomManager.TTL_MS,
      status: 'waiting',
      transportMode: 'unknown',
      chatMessages: [],
      isPasswordProtected: options?.isPasswordProtected,
      passwordMeta: options?.passwordMeta,
      selfDestruct: options?.selfDestruct,
    };

    this.roomsById.set(roomId, room);
    this.roomsByOtp.set(otp, room);
    this.socketToRoom.set(senderSocketId, roomId);
    this.totalRoomsCreated++;

    return room;
  }

  /**
   * Finds a room by OTP (normalizes whitespace/formatting)
   */
  public getRoomByOtp(rawOtp: string): EphemeralRoom | undefined {
    if (!rawOtp || typeof rawOtp !== 'string') return undefined;
    const cleanOtp = rawOtp.replace(/\s+/g, '').trim();
    const room = this.roomsByOtp.get(cleanOtp);
    if (!room) return undefined;

    // Check expiration
    if (Date.now() > room.expiresAt) {
      this.destroyRoom(room.roomId, 'expired');
      return undefined;
    }

    return room;
  }

  public getRoomById(roomId: string): EphemeralRoom | undefined {
    const room = this.roomsById.get(roomId);
    if (!room) return undefined;

    if (Date.now() > room.expiresAt) {
      this.destroyRoom(roomId, 'expired');
      return undefined;
    }

    return room;
  }

  public getRoomBySocketId(socketId: string): EphemeralRoom | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;
    return this.getRoomById(roomId);
  }

  /**
   * Connects a receiver to an existing room
   */
  public joinRoom(
    otp: string,
    receiverSocketId: string,
    receiverPublicKey?: string
  ): EphemeralRoom | null {
    const room = this.getRoomByOtp(otp);
    if (!room) return null;

    if (room.status !== 'waiting') {
      return null; // Room already paired or finished
    }

    room.receiverSocketId = receiverSocketId;
    room.receiverPublicKey = receiverPublicKey;
    room.status = 'connected';
    this.socketToRoom.set(receiverSocketId, room.roomId);

    return room;
  }

  /**
   * Update transport mode (p2p vs relay)
   */
  public setTransportMode(roomId: string, mode: 'p2p' | 'relay'): void {
    const room = this.roomsById.get(roomId);
    if (room) {
      room.transportMode = mode;
      room.status = 'transferring';
    }
  }

  public addChatMessage(roomId: string, message: unknown): void {
    const room = this.roomsById.get(roomId);
    if (room) {
      if (!room.chatMessages) room.chatMessages = [];
      room.chatMessages.push(message);
      if (room.chatMessages.length > 100) room.chatMessages.shift();
    }
  }

  public markCompleted(roomId: string): void {
    const room = this.roomsById.get(roomId);
    if (room) {
      room.status = 'completed';
      if (this.io) {
        this.io.to(room.roomId).emit('transfer-complete', { roomId });
      }
    }
  }

  /**
   * Extends room TTL while active data is flowing (supports large multi-GB transfers up to 10GB)
   */
  public touchRoomActivity(roomId: string, etaSeconds?: number): void {
    const room = this.roomsById.get(roomId);
    if (!room) return;
    const now = Date.now();
    const maxExpiry = room.createdAt + RoomManager.MAX_SESSION_MS;
    // Calculate required duration: if client reports ETA, add ETA + 5 minutes buffer!
    const extraSeconds = etaSeconds && etaSeconds > 0 ? Math.ceil(etaSeconds) + 300 : 15 * 60;
    const targetExpiry = Math.min(now + extraSeconds * 1000, maxExpiry);
    if (targetExpiry > room.expiresAt) {
      room.expiresAt = targetExpiry;
      if (this.io) {
        this.io.to(room.roomId).emit('ttl-extended', { roomId, expiresAt: room.expiresAt });
      }
    }
  }

  /**
   * S1 Item 3: Records a failed authentication/password attempt against a specific room.
   * Destroys the room immediately after 5 failed attempts from any IP.
   */
  public recordFailedAttempt(roomId: string): { destroyed: boolean; remainingAttempts: number } {
    const room = this.roomsById.get(roomId);
    if (!room) return { destroyed: false, remainingAttempts: 0 };
    room.failedAttempts = (room.failedAttempts || 0) + 1;
    const remaining = Math.max(0, RoomManager.MAX_ROOM_FAILED_ATTEMPTS - room.failedAttempts);
    if (room.failedAttempts >= RoomManager.MAX_ROOM_FAILED_ATTEMPTS) {
      this.destroyRoom(room.roomId, 'cancelled');
      return { destroyed: true, remainingAttempts: 0 };
    }
    return { destroyed: false, remainingAttempts: remaining };
  }

  /**
   * S4 Item 4: Validates if a room can switch to or use the WebSocket RAM relay fallback
   */
  public canStartRelay(roomId: string, declaredBytes?: number): { allowed: boolean; error?: string } {
    const room = this.roomsById.get(roomId);
    if (!room) return { allowed: false, error: 'Room not found.' };

    if (declaredBytes && declaredBytes > RoomManager.MAX_RELAY_TRANSFER_BYTES) {
      return {
        allowed: false,
        error: `Relay transfer limit exceeded: WebSocket RAM relay is capped at 1 GB to protect server memory (P2P direct transfer supports up to 10 GB). Please transfer directly via WebRTC P2P.`,
      };
    }

    if (!this.activeRelayRooms.has(roomId) && this.activeRelayRooms.size >= RoomManager.MAX_CONCURRENT_RELAYS) {
      return {
        allowed: false,
        error: `Server relay capacity reached (max 10 concurrent active relays). Please use direct WebRTC P2P transfer or try again shortly.`,
      };
    }

    if (this.currentActiveRelayBytes >= RoomManager.MAX_GLOBAL_RELAY_BYTES) {
      return {
        allowed: false,
        error: `Server global relay capacity exhausted (5 GB pool full). Please use direct WebRTC P2P transfer or try again shortly.`,
      };
    }

    this.activeRelayRooms.add(roomId);
    return { allowed: true };
  }

  /**
   * S4 Item 4: Records relayed chunk bytes and enforces the 1 GB per-room relay cap
   */
  public recordRelayedChunk(roomId: string, bytes: number): { allowed: boolean; error?: string } {
    const room = this.roomsById.get(roomId);
    if (!room) return { allowed: false, error: 'Room not found.' };

    const currentRoomRelayed = (this.roomRelayedBytes.get(roomId) || 0) + bytes;
    if (currentRoomRelayed > RoomManager.MAX_ROOM_RELAY_BYTES) {
      return {
        allowed: false,
        error: `Per-room relay cap exceeded (1 GB limit reached for WebSocket relay fallback). Transfer aborted.`,
      };
    }

    this.roomRelayedBytes.set(roomId, currentRoomRelayed);
    this.currentActiveRelayBytes += bytes;
    this.totalBytesRelayed += bytes;
    return { allowed: true };
  }

  /**
   * Completely destroys room state and notifies peers
   */
  public destroyRoom(roomId: string, reason: 'completed' | 'expired' | 'disconnected' | 'cancelled' = 'completed'): void {
    const room = this.roomsById.get(roomId);
    if (!room) return;

    if (this.io) {
      if (reason === 'expired') {
        this.io.to(room.senderSocketId).emit('room-expired', { roomId, reason });
        if (room.receiverSocketId) {
          this.io.to(room.receiverSocketId).emit('room-expired', { roomId, reason });
        }
      } else if (reason === 'disconnected') {
        this.io.to(room.senderSocketId).emit('peer-disconnected', { roomId, reason });
        if (room.receiverSocketId) {
          this.io.to(room.receiverSocketId).emit('peer-disconnected', { roomId, reason });
        }
      } else if (reason === 'completed') {
        this.io.to(room.senderSocketId).emit('transfer-complete', { roomId });
        if (room.receiverSocketId) {
          this.io.to(room.receiverSocketId).emit('transfer-complete', { roomId });
        }
      } else if (reason === 'cancelled') {
        this.io.to(room.senderSocketId).emit('transfer-cancelled', { roomId });
        if (room.receiverSocketId) {
          this.io.to(room.receiverSocketId).emit('transfer-cancelled', { roomId });
        }
      }
    }

    // Cleanup relay buffers
    this.activeRelayRooms.delete(roomId);
    const roomBytes = this.roomRelayedBytes.get(roomId) || 0;
    this.currentActiveRelayBytes = Math.max(0, this.currentActiveRelayBytes - roomBytes);
    this.roomRelayedBytes.delete(roomId);

    // Cleanup mappings
    this.roomsById.delete(roomId);
    this.roomsByOtp.delete(room.otp);
    this.socketToRoom.delete(room.senderSocketId);
    if (room.receiverSocketId) {
      this.socketToRoom.delete(room.receiverSocketId);
    }
  }

  /**
   * Handles peer disconnection
   */
  public handleSocketDisconnect(socketId: string): void {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return;
    const room = this.roomsById.get(roomId);
    if (room && room.status === 'completed') {
      // Completed transfers remain accessible for ongoing chat/notes until TTL expires
      return;
    }
    this.destroyRoom(roomId, 'disconnected');
  }

  /**
   * Scans and cleans up rooms exceeding 10 min TTL
   */
  private purgeExpiredRooms(): void {
    const now = Date.now();
    for (const [roomId, room] of this.roomsById.entries()) {
      // Never purge a room that is actively transferring data within the 2-hour safety ceiling
      if (room.status === 'transferring' && now < room.createdAt + RoomManager.MAX_SESSION_MS) {
        continue;
      }
      if (now > room.expiresAt) {
        this.destroyRoom(roomId, 'expired');
      }
    }
  }

  public recordRelayedBytes(bytes: number) {
    if (bytes > 0) {
      this.totalBytesRelayed += bytes;
    }
  }

  public recordTransferCompleted() {
    this.totalTransfersCompleted++;
  }

  public getStats() {
    return {
      activeRooms: this.roomsById.size,
      connectedSockets: this.socketToRoom.size,
      totalRoomsCreated: this.totalRoomsCreated,
      totalTransfersCompleted: this.totalTransfersCompleted,
      totalBytesRelayed: this.totalBytesRelayed,
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      memoryUsage: process.memoryUsage(),
    };
  }

  public dispose(): void {
    clearInterval(this.cleanupTimer);
  }
}
