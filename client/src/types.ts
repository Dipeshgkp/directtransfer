export type ConnectionStatus =
  | 'idle'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'transferring'
  | 'completed'
  | 'error'
  | 'expired';

export type TransportMode = 'unknown' | 'p2p' | 'relay';

export interface FileMetadata {
  id: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  relativePath?: string;
}

export interface TransferProgress {
  activeFileIndex: number;
  activeFileName: string;
  totalFiles: number;
  transferredBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number;
  percent: number;
}

export interface ReceivedFile {
  name: string;
  size: number;
  type: string;
  blob: Blob;
  downloadUrl: string;
  relativePath?: string;
}

export interface SignalingMessage {
  type: 'offer' | 'answer' | 'candidate';
  payload: any;
}

export interface ChatMessage {
  id: string;
  sender: 'sender' | 'receiver';
  text: string;
  timestamp: number;
}
