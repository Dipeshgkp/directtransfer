export interface FileMetaSummary {
  name: string;
  size: number;
  type: string;
  relativePath?: string;
}

export interface PasswordProtectionMeta {
  salt: string;
  iv: string;
  encryptedKey: string;
}

export interface EphemeralRoom {
  roomId: string;
  otp: string;
  senderSocketId: string;
  receiverSocketId?: string;
  senderPublicKey?: string; // ECDH public key for zero-knowledge key exchange
  receiverPublicKey?: string;
  filesMeta?: FileMetaSummary[];
  createdAt: number;
  expiresAt: number;
  status: 'waiting' | 'connected' | 'transferring' | 'completed' | 'expired';
  transportMode: 'unknown' | 'p2p' | 'relay';
  chatMessages?: any[];
  isPasswordProtected?: boolean;
  passwordMeta?: PasswordProtectionMeta;
  selfDestruct?: boolean;
  failedAttempts?: number;
  relayedBytes?: number;
}

export interface JoinRoomPayload {
  otp: string;
  publicKey?: string;
}

export interface JoinRoomResponse {
  success: boolean;
  error?: string;
  roomId?: string;
  filesMeta?: FileMetaSummary[];
  senderPublicKey?: string;
  expiresAt?: number;
  chatMessages?: any[];
  isPasswordProtected?: boolean;
  passwordMeta?: PasswordProtectionMeta;
  selfDestruct?: boolean;
  failedAttempts?: number;
  relayedBytes?: number;
}

export interface CreateRoomResponse {
  success: boolean;
  roomId: string;
  otp: string;
  expiresAt: number;
}
