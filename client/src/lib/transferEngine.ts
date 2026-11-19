import { Socket } from 'socket.io-client';
import {
  ConnectionStatus,
  FileMetadata,
  ReceivedFile,
  TransferProgress,
  TransportMode,
  ChatMessage,
} from '../types.js';
import {
  decryptChunk,
  encryptChunk,
  exportPublicKey,
  generateEcdhKeyPair,
  importPublicKey,
  deriveSharedAesKey,
  bufferToBase64Url,
  base64UrlToBuffer,
} from './crypto.js';
import { sanitizeFilename } from './fileUtils.js';
import { OpfsStorage } from './opfsStorage.js';

export interface TransferEngineOptions {
  socket: Socket;
  roomId: string;
  isSender: boolean;
  encryptionKey?: CryptoKey;
  onStatusChange?: (status: ConnectionStatus, mode: TransportMode) => void;
  onProgress?: (progress: TransferProgress) => void;
  onFilesMeta?: (files: FileMetadata[]) => void;
  onFileComplete?: (file: ReceivedFile) => void;
  onAllTransfersComplete?: (files: ReceivedFile[]) => void;
  onChatMessage?: (msg: ChatMessage) => void;
  onStorageMode?: (mode: 'opfs' | 'memory') => void;
  onError?: (err: string) => void;
}

const RTC_CHUNK_SIZE = 64 * 1024; // 64 KB for DataChannels
const RELAY_CHUNK_SIZE = 128 * 1024; // 128 KB for High-Speed Relay
const PIPELINE_CONCURRENCY = 8; // 8 chunks in-flight simultaneously (1 MB window)
const BUFFER_THRESHOLD = 256 * 1024; // 256 KB backpressure threshold
const WEBRTC_TIMEOUT_MS = 5000; // 5.0s ICE connection fallback threshold

export const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
      urls: [
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turn:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

let cachedRtcConfig: RTCConfiguration = DEFAULT_RTC_CONFIG;

export async function getRtcConfig(): Promise<RTCConfiguration> {
  try {
    const res = await fetch('/api/ice-servers');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        cachedRtcConfig = { iceServers: data.iceServers };
      }
    }
  } catch {
    // fallback to DEFAULT_RTC_CONFIG
  }
  return cachedRtcConfig;
}

export class TransferEngine {
  private socket: Socket;
  public roomId: string;
  private isSender: boolean;
  private encryptionKey?: CryptoKey;

  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private iceTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private remoteDescriptionSet = false;
  private pendingOffer: RTCSessionDescriptionInit | null = null;
  private pendingIceCandidates: RTCIceCandidateInit[] = [];

  private status: ConnectionStatus = 'idle';
  private mode: TransportMode = 'unknown';

  // Files & Progress tracking
  private filesToSend: File[] = [];
  private remoteFilesMeta: FileMetadata[] = [];
  // fileIndex -> (chunkIndex -> ArrayBuffer)
  private receivedFileChunks: Map<number, Map<number, ArrayBuffer>> = new Map();
  private fileReceivedBytes: Map<number, number> = new Map();
  public static readonly MAX_FILE_COUNT = 500;
  public static readonly MAX_TOTAL_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
  private opfsStorage: OpfsStorage = new OpfsStorage();
  private useOpfs = false;
  private receivedFiles: ReceivedFile[] = [];
  private hasDecryptionError = false;
  private seenMessageIds: Set<string> = new Set();

  // Transfer stats
  private totalTransferBytes = 0;
  private transferredBytes = 0;
  private transferStartTime = 0;
  private lastHeartbeatTime = 0;
  private isTransferring = false;
  private hasCompleted = false;

  // ECDH Key Agreement
  private ecdhKeyPair: CryptoKeyPair | null = null;

  // Callbacks
  private onStatusChange?: (status: ConnectionStatus, mode: TransportMode) => void;
  private onProgress?: (progress: TransferProgress) => void;
  private onFilesMeta?: (files: FileMetadata[]) => void;
  private onFileComplete?: (file: ReceivedFile) => void;
  private onAllTransfersComplete?: (files: ReceivedFile[]) => void;
  private onChatMessage?: (msg: ChatMessage) => void;
  private onStorageMode?: (mode: 'opfs' | 'memory') => void;
  private onError?: (err: string) => void;

  constructor(options: TransferEngineOptions) {
    this.socket = options.socket;
    this.roomId = options.roomId;
    this.isSender = options.isSender;
    this.encryptionKey = options.encryptionKey;

    this.onStatusChange = options.onStatusChange;
    this.onProgress = options.onProgress;
    this.onFilesMeta = options.onFilesMeta;
    this.onFileComplete = options.onFileComplete;
    this.onAllTransfersComplete = options.onAllTransfersComplete;
    this.onChatMessage = options.onChatMessage;
    this.onStorageMode = options.onStorageMode;
    this.onError = options.onError;

    this.setupSignalingListeners();
  }

  public setRoomId(id: string): void {
    this.roomId = id;
  }

  public setFilesToSend(files: File[]): void {
    this.filesToSend = files;
    this.totalTransferBytes = files.reduce((acc, f) => acc + f.size, 0);
  }

  public setEncryptionKey(key: CryptoKey): void {
    this.encryptionKey = key;
  }

  public getEncryptionKey(): CryptoKey | undefined {
    return this.encryptionKey;
  }

  private updateStatus(newStatus: ConnectionStatus, mode: TransportMode = this.mode): void {
    this.status = newStatus;
    this.mode = mode;
    this.onStatusChange?.(newStatus, mode);
  }

  /**
   * Initializes ECDH keys
   */
  public async initEcdh(): Promise<string> {
    this.ecdhKeyPair = await generateEcdhKeyPair();
    return exportPublicKey(this.ecdhKeyPair.publicKey);
  }

  /**
   * Completes ECDH key agreement when peer's public key arrives
   */
  public async handlePeerPublicKey(peerPubKeyBase64: string): Promise<void> {
    if (!this.ecdhKeyPair) {
      throw new Error('ECDH keypair not generated on this client');
    }
    const peerPubKey = await importPublicKey(peerPubKeyBase64);
    const derived = await deriveSharedAesKey(this.ecdhKeyPair.privateKey, peerPubKey);
    this.encryptionKey = derived;
  }

  /**
   * Setup Socket.io signaling & relay listeners
   */
  private setupSignalingListeners(): void {
    // 1. Receiver ready event
    this.socket.on('receiver-ready', async () => {
      if (this.isSender && !this.peerConnection && this.mode !== 'relay') {
        await this.startWebRtc();
      }
    });

    // 2. WebRTC Signaling Listeners
    this.socket.on('signal-offer', async (data: { sdp: RTCSessionDescriptionInit }) => {
      if (this.isSender) return;

      if (this.peerConnection) {
        await this.applyOffer(data.sdp);
      } else {
        this.pendingOffer = data.sdp;
      }
    });

    this.socket.on('signal-answer', async (data: { sdp: RTCSessionDescriptionInit }) => {
      if (this.isSender && this.peerConnection) {
        try {
          await this.peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
          this.remoteDescriptionSet = true;
          await this.drainPendingIceCandidates();
        } catch {
          this.fallbackToRelay('WebRTC answer processing failed');
        }
      }
    });

    this.socket.on('signal-ice-candidate', async (data: { candidate: RTCIceCandidateInit }) => {
      if (this.peerConnection && this.remoteDescriptionSet) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch {
          // Ignored
        }
      } else {
        this.pendingIceCandidates.push(data.candidate);
      }
    });

    // 3. Transport mode switch
    this.socket.on('transport-mode-switched', (_data: { mode: TransportMode }) => {
      this.clearIceTimeout();
      this.mode = 'relay';
      this.updateStatus('connected', 'relay');

      if (this.isSender && !this.isTransferring) {
        this.startRelayTransfer();
      }
    });

    // 4. Socket Relay Transfer Listeners (Receiver side)
    this.socket.on('relay-meta', async (data: { files: FileMetadata[] }) => {
      if (!this.isSender) {
        if (data.files.length > TransferEngine.MAX_FILE_COUNT) {
          this.onError?.(`Security alert: file count (${data.files.length}) exceeds 500 limit.`);
          return;
        }
        const total = data.files.reduce((acc, f) => acc + f.size, 0);
        if (total > TransferEngine.MAX_TOTAL_BYTES) {
          this.onError?.('Security alert: transfer exceeds 10 GB limit.');
          return;
        }
        this.remoteFilesMeta = data.files;
        this.totalTransferBytes = total;
        this.transferredBytes = 0;
        this.transferStartTime = Date.now();
        this.updateStatus('transferring', 'relay');
        this.onFilesMeta?.(data.files);
        await this.prepareOpfsForFiles(data.files);
      }
    });

    this.socket.on('relay-chunk', async (data: {
      fileIndex: number;
      chunkIndex: number;
      totalChunks: number;
      encryptedData: ArrayBuffer | Uint8Array;
    }) => {
      if (!this.isSender) {
        if (this.status !== 'transferring') {
          this.updateStatus('transferring', 'relay');
        }
        await this.handleReceivedChunk(data.fileIndex, data.chunkIndex, data.encryptedData);
      }
    });

    this.socket.on('relay-eof', async () => {
      if (!this.isSender) {
        await this.finalizeAllTransfers();
      }
    });

    // 5. Ephemeral Chat Messages over Relay
    this.socket.on('chat-message', async (data: {
      id: string;
      sender: 'sender' | 'receiver';
      text: string;
      encrypted?: boolean;
      encryptedText?: string;
      timestamp: number;
    }) => {
      if (!data || !data.id || this.seenMessageIds.has(data.id)) return;
      this.seenMessageIds.add(data.id);

      let text = data.text;
      if (data.encrypted && this.encryptionKey && data.encryptedText) {
        try {
          const buf = base64UrlToBuffer(data.encryptedText);
          const decrypted = await decryptChunk(this.encryptionKey, buf);
          text = new TextDecoder().decode(decrypted);
        } catch {
          text = data.text;
        }
      }
      this.onChatMessage?.({
        id: data.id,
        sender: data.sender,
        text,
        timestamp: data.timestamp,
      });
    });

    // 6. Transfer cancelled by peer or destroyed by security limits
    this.socket.on('transfer-cancelled', (data: { reason?: string }) => {
      this.isTransferring = false;
      this.clearIceTimeout();
      this.destroy();
      this.updateStatus('error', this.mode);
      this.onError?.(data?.reason || 'Transfer was cancelled by peer');
    });

    this.socket.on('transfer-error', (data: { error?: string }) => {
      this.isTransferring = false;
      this.clearIceTimeout();
      this.destroy();
      this.updateStatus('error', this.mode);
      this.onError?.(data?.error || 'Relay transfer limit reached');
    });

    this.socket.on('room-destroyed', (data: { reason?: string }) => {
      this.isTransferring = false;
      this.clearIceTimeout();
      this.destroy();
      this.updateStatus('error', this.mode);
      this.onError?.(data?.reason || 'Room was destroyed for security');
    });
  }

  private async applyOffer(sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.peerConnection) return;
    try {
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sdp));
      this.remoteDescriptionSet = true;
      await this.drainPendingIceCandidates();

      const answer = await this.peerConnection.createAnswer();
      await this.peerConnection.setLocalDescription(answer);
      this.socket.emit('signal-answer', { roomId: this.roomId, sdp: answer });
    } catch {
      this.fallbackToRelay('WebRTC offer processing failed');
    }
  }

  private async drainPendingIceCandidates(): Promise<void> {
    if (!this.peerConnection || !this.remoteDescriptionSet) return;
    while (this.pendingIceCandidates.length > 0) {
      const candidate = this.pendingIceCandidates.shift();
      if (candidate) {
        try {
          await this.peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Stale candidate
        }
      }
    }
  }

  public async startWebRtc(): Promise<void> {
    if (this.peerConnection) return;
    this.updateStatus('connecting', 'unknown');

    try {
      const rtcConfig = await getRtcConfig();
      this.peerConnection = new RTCPeerConnection(rtcConfig);

      this.peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          this.socket.emit('signal-ice-candidate', {
            roomId: this.roomId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      this.peerConnection.oniceconnectionstatechange = () => {
        const state = this.peerConnection?.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          this.clearIceTimeout();
          this.updateStatus('connected', 'p2p');
        } else if (state === 'failed' || state === 'disconnected') {
          this.fallbackToRelay('WebRTC ICE failed');
        }
      };

      if (this.isSender) {
        this.dataChannel = this.peerConnection.createDataChannel('directtransfer-transfer', {
          ordered: true,
        });
        this.dataChannel.binaryType = 'arraybuffer';
        this.dataChannel.bufferedAmountLowThreshold = BUFFER_THRESHOLD;
        this.setupDataChannelEvents(this.dataChannel);

        const offer = await this.peerConnection.createOffer();
        await this.peerConnection.setLocalDescription(offer);
        this.socket.emit('signal-offer', { roomId: this.roomId, sdp: offer });
      } else {
        this.peerConnection.ondatachannel = (event) => {
          this.dataChannel = event.channel;
          this.dataChannel.binaryType = 'arraybuffer';
          this.setupDataChannelEvents(this.dataChannel);
        };

        if (this.pendingOffer) {
          const offerToApply = this.pendingOffer;
          this.pendingOffer = null;
          await this.applyOffer(offerToApply);
        }

        this.socket.emit('receiver-ready', { roomId: this.roomId });
      }

      this.iceTimeoutTimer = setTimeout(() => {
        if (this.mode !== 'p2p') {
          this.fallbackToRelay('WebRTC connection timed out (3.5s) - College NAT fallback');
        }
      }, WEBRTC_TIMEOUT_MS);

    } catch (err: any) {
      this.fallbackToRelay(err?.message || 'WebRTC setup error');
    }
  }

  private clearIceTimeout(): void {
    if (this.iceTimeoutTimer) {
      clearTimeout(this.iceTimeoutTimer);
      this.iceTimeoutTimer = null;
    }
  }

  public fallbackToRelay(reason: string): void {
    this.clearIceTimeout();

    if (this.mode === 'relay') return;
    this.mode = 'relay';

    if (this.dataChannel) {
      try { this.dataChannel.close(); } catch {}
      this.dataChannel = null;
    }
    if (this.peerConnection) {
      try { this.peerConnection.close(); } catch {}
      this.peerConnection = null;
    }

    this.socket.emit('switch-to-relay', {
      roomId: this.roomId,
      reason,
      declaredBytes: this.totalTransferBytes,
    });
    this.updateStatus('connected', 'relay');

    if (this.isSender && !this.isTransferring) {
      this.startRelayTransfer();
    }
  }

  private setupDataChannelEvents(channel: RTCDataChannel): void {
    channel.onopen = () => {
      this.clearIceTimeout();
      this.updateStatus('connected', 'p2p');
      if (this.isSender && !this.isTransferring) {
        this.startDataChannelTransfer();
      }
    };

    channel.onclose = () => {
      if (!this.hasCompleted && this.status !== 'error') {
        this.updateStatus('error', this.mode);
      }
    };

    channel.onerror = () => {
      if (this.mode !== 'relay') {
        this.fallbackToRelay('DataChannel error');
      }
    };

    channel.onmessage = async (event) => {
      if (typeof event.data === 'string') {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'META') {
            if (msg.files.length > TransferEngine.MAX_FILE_COUNT) {
              this.onError?.(`Security alert: file count (${msg.files.length}) exceeds 500 limit.`);
              return;
            }
            const total = msg.files.reduce((a: number, b: FileMetadata) => a + b.size, 0);
            if (total > TransferEngine.MAX_TOTAL_BYTES) {
              this.onError?.('Security alert: transfer exceeds 10 GB limit.');
              return;
            }
            this.remoteFilesMeta = msg.files;
            this.totalTransferBytes = total;
            this.transferredBytes = 0;
            this.transferStartTime = Date.now();
            this.updateStatus('transferring', 'p2p');
            this.onFilesMeta?.(msg.files);
            await this.prepareOpfsForFiles(msg.files);
          } else if (msg.type === 'EOF') {
            await this.finalizeAllTransfers();
          } else if (msg.type === 'CHAT') {
            if (!msg.id || this.seenMessageIds.has(msg.id)) return;
            this.seenMessageIds.add(msg.id);

            let text = msg.text;
            if (msg.encrypted && this.encryptionKey && msg.encryptedText) {
              try {
                const buf = base64UrlToBuffer(msg.encryptedText);
                const decrypted = await decryptChunk(this.encryptionKey, buf);
                text = new TextDecoder().decode(decrypted);
              } catch {
                text = msg.text;
              }
            }
            this.onChatMessage?.({
              id: msg.id,
              sender: msg.sender,
              text,
              timestamp: msg.timestamp,
            });
          }
        } catch (err: any) {
          this.onError?.('Failed to parse signaling message: ' + err.message);
        }
      } else if (event.data instanceof ArrayBuffer) {
        // 8-byte header: Uint32 fileIndex, Uint32 chunkIndex
        const view = new DataView(event.data);
        const fileIndex = view.getUint32(0, false);
        const chunkIndex = view.getUint32(4, false);
        const encryptedChunk = event.data.slice(8);
        await this.handleReceivedChunk(fileIndex, chunkIndex, encryptedChunk);
      }
    };
  }

  public async startDataChannelTransfer(): Promise<void> {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') return;
    if (this.isTransferring || this.filesToSend.length === 0) return;

    this.isTransferring = true;
    this.transferStartTime = Date.now();
    this.updateStatus('transferring', 'p2p');

    const metaList: FileMetadata[] = this.filesToSend.map((f, idx) => ({
      id: `${idx}-${f.name}`,
      name: f.name,
      size: f.size,
      type: f.type || 'application/octet-stream',
      lastModified: f.lastModified,
    }));

    this.dataChannel.send(JSON.stringify({ type: 'META', files: metaList }));

    for (let fIdx = 0; fIdx < this.filesToSend.length; fIdx++) {
      const file = this.filesToSend[fIdx];
      let offset = 0;
      let chunkIdx = 0;

      while (offset < file.size) {
        if (this.dataChannel.bufferedAmount > BUFFER_THRESHOLD) {
          await this.waitForDataChannelBuffer();
        }

        const slice = file.slice(offset, offset + RTC_CHUNK_SIZE);
        const buffer = await slice.arrayBuffer();

        let chunkToSend = buffer;
        if (this.encryptionKey) {
          chunkToSend = await encryptChunk(this.encryptionKey, buffer);
        }

        // 8-byte header: fileIndex (4 bytes) + chunkIndex (4 bytes)
        const packet = new Uint8Array(8 + chunkToSend.byteLength);
        const view = new DataView(packet.buffer);
        view.setUint32(0, fIdx, false);
        view.setUint32(4, chunkIdx, false);
        packet.set(new Uint8Array(chunkToSend), 8);

        this.dataChannel.send(packet.buffer);

        offset += slice.size;
        chunkIdx++;
        this.transferredBytes += slice.size;
        this.reportProgress(fIdx, file.name);
      }
    }

    this.dataChannel.send(JSON.stringify({ type: 'EOF' }));
    this.hasCompleted = true;
    this.isTransferring = false;
    this.updateStatus('completed', 'p2p');
  }

  private waitForDataChannelBuffer(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.dataChannel || this.dataChannel.bufferedAmount <= BUFFER_THRESHOLD) {
        resolve();
        return;
      }
      this.dataChannel.onbufferedamountlow = () => {
        if (this.dataChannel) {
          this.dataChannel.onbufferedamountlow = null;
        }
        resolve();
      };
    });
  }

  public async startRelayTransfer(): Promise<void> {
    if (this.isTransferring || this.filesToSend.length === 0) return;
    this.isTransferring = true;
    this.transferStartTime = Date.now();
    this.updateStatus('transferring', 'relay');

    const metaList: FileMetadata[] = this.filesToSend.map((f, idx) => ({
      id: `${idx}-${f.name}`,
      name: f.name,
      size: f.size,
      type: f.type || 'application/octet-stream',
      lastModified: f.lastModified,
    }));

    this.socket.emit('relay-meta', { roomId: this.roomId, files: metaList });

    for (let fIdx = 0; fIdx < this.filesToSend.length; fIdx++) {
      const file = this.filesToSend[fIdx];
      const totalChunks = Math.ceil(file.size / RELAY_CHUNK_SIZE);
      let offset = 0;
      let chunkIdx = 0;

      const inFlight = new Set<Promise<void>>();

      while (offset < file.size) {
        const slice = file.slice(offset, offset + RELAY_CHUNK_SIZE);
        const buffer = await slice.arrayBuffer();

        let chunkToSend = buffer;
        if (this.encryptionKey) {
          chunkToSend = await encryptChunk(this.encryptionKey, buffer);
        }

        const currentChunkIdx = chunkIdx;
        const currentSliceSize = slice.size;

        const sendPromise = new Promise<void>((resolve) => {
          this.socket.emit(
            'relay-chunk',
            {
              roomId: this.roomId,
              fileIndex: fIdx,
              chunkIndex: currentChunkIdx,
              totalChunks,
              encryptedData: chunkToSend,
            },
            () => resolve()
          );
        }).then(() => {
          this.transferredBytes += currentSliceSize;
          this.reportProgress(fIdx, file.name);
        });

        inFlight.add(sendPromise);
        sendPromise.finally(() => inFlight.delete(sendPromise));

        if (inFlight.size >= PIPELINE_CONCURRENCY) {
          await Promise.race(inFlight);
        }

        offset += slice.size;
        chunkIdx++;
      }

      await Promise.all(inFlight);
    }

    this.socket.emit('relay-eof', { roomId: this.roomId });
    this.hasCompleted = true;
    this.isTransferring = false;
    this.updateStatus('completed', 'relay');
  }

  private async prepareOpfsForFiles(files: FileMetadata[]): Promise<void> {
    try {
      const available = await OpfsStorage.checkAvailable();
      if (available) {
        this.useOpfs = true;
        this.onStorageMode?.('opfs');
        for (let i = 0; i < files.length; i++) {
          await this.opfsStorage.initFile(i);
        }
      } else {
        this.useOpfs = false;
        this.onStorageMode?.('memory');
      }
    } catch {
      this.useOpfs = false;
      this.onStorageMode?.('memory');
    }
  }

  private async handleReceivedChunk(
    fileIndex: number,
    chunkIndex: number,
    rawEncryptedData: ArrayBuffer | Uint8Array
  ): Promise<void> {
    let encryptedBuffer: ArrayBuffer;
    if (rawEncryptedData instanceof ArrayBuffer) {
      encryptedBuffer = rawEncryptedData;
    } else if (ArrayBuffer.isView(rawEncryptedData)) {
      encryptedBuffer = (rawEncryptedData.buffer as ArrayBuffer).slice(
        rawEncryptedData.byteOffset,
        rawEncryptedData.byteOffset + rawEncryptedData.byteLength
      );
    } else {
      encryptedBuffer = rawEncryptedData as ArrayBuffer;
    }

    let decryptedBuffer = encryptedBuffer;
    if (this.encryptionKey) {
      try {
        decryptedBuffer = await decryptChunk(this.encryptionKey, encryptedBuffer);
      } catch (err: any) {
        this.hasDecryptionError = true;
        this.onError?.('Decryption failed for received chunk: ' + (err.message || 'Key mismatch'));
        return;
      }
    }

    const chunkSize = this.mode === 'p2p' ? RTC_CHUNK_SIZE : RELAY_CHUNK_SIZE;
    const chunkOffset = chunkIndex * chunkSize;

    // S6 Item 3: Validate received bytes against declared size; abort on mismatch/overflow
    const fileMeta = this.remoteFilesMeta[fileIndex];
    if (fileMeta) {
      const prevBytes = this.fileReceivedBytes.get(fileIndex) || 0;
      const nextBytes = prevBytes + decryptedBuffer.byteLength;
      if (nextBytes > fileMeta.size + chunkSize) {
        this.destroy();
        this.onError?.(`Security alert: received data for ${fileMeta.name} (${nextBytes} bytes) exceeds declared size (${fileMeta.size} bytes). Transfer aborted.`);
        return;
      }
      this.fileReceivedBytes.set(fileIndex, nextBytes);
    }

    if (this.useOpfs) {
      const written = await this.opfsStorage.writeChunk(fileIndex, chunkOffset, decryptedBuffer);
      if (!written) {
        if (!this.receivedFileChunks.has(fileIndex)) {
          this.receivedFileChunks.set(fileIndex, new Map<number, ArrayBuffer>());
        }
        this.receivedFileChunks.get(fileIndex)!.set(chunkIndex, decryptedBuffer);
      }
    } else {
      if (!this.receivedFileChunks.has(fileIndex)) {
        this.receivedFileChunks.set(fileIndex, new Map<number, ArrayBuffer>());
      }
      this.receivedFileChunks.get(fileIndex)!.set(chunkIndex, decryptedBuffer);
    }

    this.transferredBytes += decryptedBuffer.byteLength;
    const fileName = fileMeta ? fileMeta.name : `File ${fileIndex + 1}`;
    this.reportProgress(fileIndex, fileName);
  }

  private async finalizeAllTransfers(): Promise<void> {
    if (this.hasCompleted) return;
    if (this.hasDecryptionError) {
      this.onError?.('File transfer aborted: decryption failed. Please verify keys and retry.');
      return;
    }
    this.hasCompleted = true;

    for (let fIdx = 0; fIdx < this.remoteFilesMeta.length; fIdx++) {
      const meta = this.remoteFilesMeta[fIdx];
      let blob: Blob | null = null;

      if (this.useOpfs) {
        blob = await this.opfsStorage.finalizeFile(fIdx, meta.type || 'application/octet-stream');
      }

      if (!blob) {
        const chunkMap = this.receivedFileChunks.get(fIdx) || new Map<number, ArrayBuffer>();
        const chunkSize = this.mode === 'p2p' ? RTC_CHUNK_SIZE : RELAY_CHUNK_SIZE;
        const totalExpected = Math.ceil(meta.size / chunkSize);

        const sortedChunks: ArrayBuffer[] = [];
        for (let i = 0; i < totalExpected; i++) {
          const c = chunkMap.get(i);
          if (c) {
            sortedChunks.push(c);
          }
        }

        blob = new Blob(sortedChunks, { type: meta.type || 'application/octet-stream' });
      }

      const safeName = sanitizeFilename(meta.name);
      const downloadUrl = URL.createObjectURL(blob);

      const receivedFile: ReceivedFile = {
        name: safeName,
        size: meta.size,
        type: meta.type,
        blob,
        downloadUrl,
        relativePath: meta.relativePath,
      };

      this.receivedFiles.push(receivedFile);
      this.onFileComplete?.(receivedFile);
    }

    this.updateStatus('completed', this.mode);
    this.onAllTransfersComplete?.(this.receivedFiles);

    this.socket.emit('transfer-finished', { roomId: this.roomId });
  }

  private reportProgress(activeFileIndex: number, activeFileName: string): void {
    const elapsedSec = (Date.now() - this.transferStartTime) / 1000;
    const speedBytesPerSec = elapsedSec > 0 ? this.transferredBytes / elapsedSec : 0;
    const remainingBytes = Math.max(0, this.totalTransferBytes - this.transferredBytes);
    const etaSeconds = speedBytesPerSec > 0 ? remainingBytes / speedBytesPerSec : 0;
    const percent = this.totalTransferBytes > 0
      ? Math.min(100, Math.round((this.transferredBytes / this.totalTransferBytes) * 100))
      : 0;

    this.onProgress?.({
      activeFileIndex,
      activeFileName,
      totalFiles: this.isSender ? this.filesToSend.length : this.remoteFilesMeta.length,
      transferredBytes: this.transferredBytes,
      totalBytes: this.totalTransferBytes,
      speedBytesPerSec,
      etaSeconds,
      percent,
    });

    // Periodically emit transfer heartbeat so room TTL automatically expands past remaining ETA
    const now = Date.now();
    if (now - this.lastHeartbeatTime > 3000) {
      this.lastHeartbeatTime = now;
      this.socket.emit('transfer-heartbeat', {
        roomId: this.roomId,
        percent,
        etaSeconds: Math.ceil(etaSeconds),
      });
    }
  }

  public async sendChatMessage(text: string): Promise<ChatMessage> {
    const msgId = (typeof window !== 'undefined' && window.crypto?.randomUUID)
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;

    const msg: ChatMessage = {
      id: msgId,
      sender: this.isSender ? 'sender' : 'receiver',
      text,
      timestamp: Date.now(),
    };

    this.seenMessageIds.add(msg.id);

    let encryptedText: string | undefined;
    if (this.encryptionKey) {
      try {
        const encoded = new TextEncoder().encode(text);
        const encBuffer = await encryptChunk(this.encryptionKey, encoded.buffer as ArrayBuffer);
        encryptedText = bufferToBase64Url(encBuffer);
      } catch {
        // Fallback
      }
    }

    const payload = {
      id: msg.id,
      sender: msg.sender,
      text: msg.text,
      encrypted: !!encryptedText,
      encryptedText,
      timestamp: msg.timestamp,
    };

    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      try {
        this.dataChannel.send(JSON.stringify({ type: 'CHAT', ...payload }));
      } catch {
        // Ignore
      }
    }

    // Always emit over socket room relay to guarantee delivery
    this.socket.emit('chat-message', {
      roomId: this.roomId,
      message: payload,
    });

    return msg;
  }

  public cancelTransfer(reason?: string): void {
    this.isTransferring = false;
    this.clearIceTimeout();
    this.socket.emit('cancel-transfer', {
      roomId: this.roomId,
      reason: reason || 'Transfer cancelled by user',
    });
    this.destroy();
    this.updateStatus('error', this.mode);
    this.onError?.(reason || 'Transfer was cancelled');
  }

  public destroy(): void {
    this.clearIceTimeout();
    if (this.dataChannel) {
      try { this.dataChannel.close(); } catch {}
      this.dataChannel = null;
    }
    if (this.peerConnection) {
      try { this.peerConnection.close(); } catch {}
      this.peerConnection = null;
    }
    this.receivedFileChunks.clear();
    this.opfsStorage.cleanup();
  }
}
