import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { EphemeralRoom, FileMetaSummary } from './types.js';

export class RoomManager {
  private roomsByOtp: Map<string, EphemeralRoom> = new Map();
  private roomsById: Map<string, EphemeralRoom> = new Map();
  private socketToRoom: Map<string, string> = new Map();
  private io?: Server;
  private cleanupTimer: NodeJS.Timeout;

  public static readonly TTL_MS = 15 * 60 * 1000; // 15 minutes base TTL
  public static readonly MAX_SESSION_MS = 120 * 60 * 1000; // 2 hours max lifetime for large beams (10GB)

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
    filesMeta?: FileMetaSummary[]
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
    };

    this.roomsById.set(roomId, room);
    this.roomsByOtp.set(otp, room);
    this.socketToRoom.set(senderSocketId, roomId);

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
   * Completely destroys room state and notifies peers
   */
  public destroyRoom(roomId: string, reason: 'completed' | 'expired' | 'disconnected' = 'completed'): void {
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
      }
    }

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

  public getStats() {
    return {
      activeRooms: this.roomsById.size,
      connectedSockets: this.socketToRoom.size,
    };
  }

  public dispose(): void {
    clearInterval(this.cleanupTimer);
  }
}
