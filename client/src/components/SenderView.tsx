import React, { useState, useRef, useEffect, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { io, Socket } from 'socket.io-client';
import {
  UploadCloud,
  File as FileIcon,
  Copy,
  Check,
  Share2,
  Lock,
  ArrowRight,
  RotateCcw,
  AlertTriangle,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.js';
import { ChatPanel } from './ChatPanel.js';
import { NoteDropComposer } from './NoteDropComposer.js';
import { TransferEngine } from '../lib/transferEngine.js';
import {
  generateAesKey,
  exportAesKey,
} from '../lib/crypto.js';
import { formatBytes, formatSpeed, formatEta } from '../lib/fileUtils.js';
import {
  ConnectionStatus,
  FileMetadata,
  TransferProgress,
  TransportMode,
  ChatMessage,
} from '../types.js';

const MAX_TOTAL_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB

export const SenderView: React.FC = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [totalSize, setTotalSize] = useState<number>(0);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [transportMode, setTransportMode] = useState<TransportMode>('unknown');
  const [otp, setOtp] = useState<string>('');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [expiresAt, setExpiresAt] = useState<number | undefined>();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [showDropComposer, setShowDropComposer] = useState<boolean>(false);

  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isWindowDragging, setIsWindowDragging] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const engineRef = useRef<TransferEngine | null>(null);
  const wakeLockRef = useRef<any>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  const acquireWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      }
    } catch {}
  };

  const releaseWakeLock = () => {
    if (wakeLockRef.current) {
      try {
        wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
    }
  };

  // Clean up only on component unmount
  useEffect(() => {
    return () => {
      releaseWakeLock();
      engineRef.current?.destroy();
      socketRef.current?.disconnect();
    };
  }, []);

  // Global paste and drag-drop event listeners
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (statusRef.current !== 'idle') return;
      if (e.clipboardData && e.clipboardData.files && e.clipboardData.files.length > 0) {
        handleFileSelection(e.clipboardData.files);
      }
    };

    const handleWindowDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (statusRef.current === 'idle') setIsWindowDragging(true);
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      e.preventDefault();
      if (e.clientX <= 0 || e.clientY <= 0) {
        setIsWindowDragging(false);
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsWindowDragging(false);
      if (statusRef.current === 'idle' && e.dataTransfer && e.dataTransfer.files) {
        handleFileSelection(e.dataTransfer.files);
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, []);

  const handleFileSelection = (selectedFiles: FileList | null) => {
    if (!selectedFiles || selectedFiles.length === 0) return;

    const fileArray = Array.from(selectedFiles);
    const newTotal = fileArray.reduce((acc, f) => acc + f.size, 0);

    if (newTotal > MAX_TOTAL_SIZE) {
      setErrorMessage(`Total file size (${formatBytes(newTotal)}) exceeds 10 GB limit.`);
      return;
    }

    setErrorMessage('');
    setFiles(fileArray);
    setTotalSize(newTotal);
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleFileSelection(e.dataTransfer.files);
  };

  const handleCreateRoom = useCallback(async (isTextOnly = false) => {
    if (!isTextOnly && files.length === 0) return;

    try {
      setStatus('waiting');
      setErrorMessage('');

      // Generate AES-256-GCM symmetric key for E2EE
      const aesKey = await generateAesKey();
      const rawBase64Key = await exportAesKey(aesKey);

      // Connect to signaling server
      const serverUrl = window.location.origin;
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      // Extract metadata summary
      const filesToSend = isTextOnly ? [] : files;
      const filesMeta: FileMetadata[] = filesToSend.map((f, idx) => ({
        id: `${idx}-${f.name}`,
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
        lastModified: f.lastModified,
      }));

      // Initialize Transfer Engine with E2EE key
      const engine = new TransferEngine({
        socket,
        roomId: '', // Set once created
        isSender: true,
        encryptionKey: aesKey,
        onStatusChange: (newStatus, mode) => {
          setStatus(newStatus);
          setTransportMode(mode);
          if (newStatus === 'transferring') {
            acquireWakeLock();
          } else if (newStatus === 'completed' || newStatus === 'error' || newStatus === 'expired') {
            releaseWakeLock();
          }
        },
        onProgress: (p) => {
          setProgress(p);
        },
        onChatMessage: (msg) => {
          setMessages((prev) => [...prev, msg]);
        },
        onError: (err) => {
          setErrorMessage(err);
        },
      });
      engine.setFilesToSend(filesToSend);
      engineRef.current = engine;

      // Generate ECDH public key for fallback manual OTP joins
      const senderPublicKey = await engine.initEcdh();

      // Emit room creation to signaling server
      socket.emit('create-room', {
        senderPublicKey,
        filesMeta: filesMeta.map(m => ({ name: m.name, size: m.size, type: m.type })),
      }, (res: any) => {
        if (!res || !res.success) {
          setErrorMessage(res?.error || 'Failed to initialize ephemeral room.');
          setStatus('error');
          return;
        }

        const roomOtp = res.otp;
        const roomExpires = res.expiresAt;
        setOtp(roomOtp);
        setExpiresAt(roomExpires);

        // Build QR and direct receiver link with #key= in hash fragment
        const currentOrigin = window.location.origin;
        const receiverUrl = `${currentOrigin}/?code=${roomOtp}#key=${rawBase64Key}`;
        setQrUrl(receiverUrl);

        // Update engine's roomId
        engine.setRoomId(res.roomId);

        // When receiver joins, negotiate WebRTC connection
        socket.on('room-joined', async (data: { receiverPublicKey?: string; hasKeyFromHash?: boolean }) => {
          if (!data.hasKeyFromHash && data.receiverPublicKey) {
            // Receiver joined manually with 6-digit code: derive shared ECDH key
            await engine.handlePeerPublicKey(data.receiverPublicKey);
          }
          await engine.startWebRtc();
        });

        socket.on('peer-disconnected', () => {
          if (statusRef.current !== 'completed') {
            setStatus('error');
            setErrorMessage('Receiver disconnected prematurely.');
          }
        });

        socket.on('ttl-extended', (data: { expiresAt: number }) => {
          if (data?.expiresAt) setExpiresAt(data.expiresAt);
        });

        socket.on('room-expired', () => {
          setStatus('expired');
        });
      });

    } catch (err: any) {
      setErrorMessage(err.message || 'Encryption or connection error');
      setStatus('error');
    }
  }, [files, status]);

  const copyToClipboard = (text: string, type: 'code' | 'link') => {
    navigator.clipboard.writeText(text);
    if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } else {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!engineRef.current) return;
    try {
      const sentMsg = await engineRef.current.sendChatMessage(text);
      setMessages((prev) => [...prev, sentMsg]);
    } catch (err) {
      console.error('Failed to send text message:', err);
    }
  };

  const handleReset = () => {
    engineRef.current?.destroy();
    socketRef.current?.disconnect();
    setFiles([]);
    setTotalSize(0);
    setStatus('idle');
    setTransportMode('unknown');
    setOtp('');
    setQrUrl('');
    setProgress(null);
    setMessages([]);
    setErrorMessage('');
  };

  if (showDropComposer) {
    return <NoteDropComposer onClose={() => setShowDropComposer(false)} />;
  }

  return (
    <div className="w-full max-w-xl mx-auto space-y-6">
      {/* File Upload Stage */}
      {status === 'idle' && (
        <div className="space-y-6">
          <div
            onDragOver={onDragOver}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className="group relative border-2 border-dashed border-slate-700 hover:border-emerald-500/80 bg-slate-900/40 hover:bg-slate-900/80 transition-all duration-300 rounded-3xl p-8 sm:p-12 text-center cursor-pointer overflow-hidden shadow-2xl"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleFileSelection(e.target.files)}
            />

            <div className="flex flex-col items-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:scale-110 group-hover:bg-emerald-500/20 transition-all duration-300 shadow-[0_0_20px_rgba(34,197,94,0.15)]">
                <UploadCloud className="w-8 h-8" />
              </div>

              <div>
                <h3 className="text-lg font-semibold text-white group-hover:text-emerald-400 transition-colors">
                  Tap or Drag Files Here
                </h3>
                <p className="text-sm text-slate-400 mt-1">
                  PDFs, DOCX, ZIPs, photos, videos — any file format
                </p>
                <p className="text-xs text-slate-500 mt-2 font-mono">
                  Up to 10 GB total · Zero server storage
                </p>
              </div>
            </div>
          </div>

          {/* Selected Files Preview */}
          {files.length > 0 ? (
            <div className="bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-300">
                  {files.length} {files.length === 1 ? 'file' : 'files'} selected
                </span>
                <span className="text-xs font-mono font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  {formatBytes(totalSize)}
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {files.map((file, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800/40 border border-slate-700/50 text-xs"
                  >
                    <div className="flex items-center space-x-2.5 truncate">
                      <FileIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate text-slate-200 font-medium">{file.name}</span>
                    </div>
                    <span className="text-slate-400 font-mono shrink-0 ml-2">
                      {formatBytes(file.size)}
                    </span>
                  </div>
                ))}
              </div>

              <button
                onClick={() => handleCreateRoom(false)}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl font-semibold text-sm bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 shadow-[0_0_25px_rgba(34,197,94,0.35)] active:scale-[0.99] transition-all cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Generate Secure Beam
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-800"></div>
                <span className="flex-shrink mx-4 text-[11px] uppercase tracking-widest text-slate-500 font-mono">OR</span>
                <div className="flex-grow border-t border-slate-800"></div>
              </div>

              <button
                type="button"
                onClick={() => handleCreateRoom(true)}
                className="w-full flex items-center justify-between p-4 px-6 rounded-2xl bg-slate-900/60 hover:bg-slate-900/90 border border-slate-800 hover:border-cyan-500/50 text-slate-200 hover:text-white transition-all shadow-xl group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
                    <MessageSquare className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-semibold text-white group-hover:text-cyan-400 transition-colors">
                      Communicate Only (No files needed)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Direct text notes, URLs, print instructions & credentials
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-1 transition-all" />
              </button>

              <button
                type="button"
                onClick={() => setShowDropComposer(true)}
                className="w-full flex items-center justify-between p-4 px-6 rounded-2xl bg-slate-900/60 hover:bg-slate-900/90 border border-slate-800 hover:border-emerald-500/50 text-slate-200 hover:text-white transition-all shadow-xl group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-semibold text-white group-hover:text-emerald-400 transition-colors">
                      Drop Inbox Note (Target Code: D1234D)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Submit persistent plain-text note directly to admin vault
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ephemeral Room Active Stage */}
      {status !== 'idle' && (
        <div className="space-y-6">
          <StatusBadge
            status={status}
            mode={transportMode}
            expiresAt={expiresAt}
            onExpire={() => setStatus('expired')}
          />

          {/* QR Code and OTP Presentation Card */}
          {(status === 'waiting' || status === 'connecting') && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 p-6 sm:p-8 space-y-6 text-center shadow-2xl">
              <div className="space-y-1">
                <span className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
                  Ephemeral Desktop Receiver
                </span>
                <h2 className="text-xl font-bold text-white">
                  Scan QR or Enter 6-Digit Code
                </h2>
                <p className="text-xs text-slate-400">
                  Open DropBeam on the college PC to accept this transfer
                </p>
              </div>

              {/* QR Code Box */}
              {qrUrl && (
                <div className="inline-block p-4 bg-white rounded-2xl shadow-xl shadow-black/50 border border-slate-200">
                  <QRCodeSVG
                    value={qrUrl}
                    size={190}
                    level="M"
                    includeMargin={false}
                  />
                </div>
              )}

              {/* 6-Digit OTP Box */}
              {otp && (
                <div className="space-y-3">
                  <div className="flex items-center justify-center gap-2">
                    <div className="px-6 py-3 rounded-2xl bg-slate-950 border border-emerald-500/40 text-emerald-400 font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.25em] shadow-[0_0_20px_rgba(34,197,94,0.15)]">
                      {otp.slice(0, 3)} {otp.slice(3)}
                    </div>
                    <button
                      onClick={() => copyToClipboard(otp, 'code')}
                      className="p-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-all"
                      title="Copy OTP"
                    >
                      {copiedCode ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
                    </button>
                  </div>

                  <div className="flex justify-center">
                    <button
                      onClick={() => copyToClipboard(qrUrl, 'link')}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-emerald-400 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {copiedLink ? 'Receiver link copied to clipboard!' : 'Copy direct receiver link'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Transfer In-Progress Progress Bar Card */}
          {(status === 'transferring' || status === 'connected') && progress && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 p-6 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 truncate max-w-[200px]">
                  Sending <strong className="text-white">{progress.activeFileName}</strong>
                </span>
                <span className="font-mono text-emerald-400 font-bold text-base">
                  {progress.percent}%
                </span>
              </div>

              {/* Animated Progress Bar */}
              <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-green-400 rounded-full transition-all duration-200 shadow-[0_0_12px_rgba(34,197,94,0.5)]"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              {/* Transfer Metrics: Speed, Transferred, ETA */}
              <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                  <span className="block text-slate-500 text-[10px] uppercase font-mono">Speed</span>
                  <span className="font-mono font-semibold text-white">
                    {formatSpeed(progress.speedBytesPerSec)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                  <span className="block text-slate-500 text-[10px] uppercase font-mono">Sent</span>
                  <span className="font-mono font-semibold text-white">
                    {formatBytes(progress.transferredBytes)} / {formatBytes(progress.totalBytes)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                  <span className="block text-slate-500 text-[10px] uppercase font-mono">Est. Remaining</span>
                  <span className="font-mono font-semibold text-white">
                    {formatEta(progress.etaSeconds)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Transfer Complete Card */}
          {status === 'completed' && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-emerald-500/30 p-8 text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto shadow-[0_0_25px_rgba(34,197,94,0.25)]">
                <Check className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">Transfer Complete!</h3>
                <p className="text-xs text-slate-400">
                  Files transferred securely to the receiver. Ephemeral keys destroyed.
                </p>
              </div>

              <button
                onClick={handleReset}
                className="inline-flex items-center gap-2 py-3 px-6 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Send Another Beam
              </button>
            </div>
          )}

          {/* Expired or Error Card */}
          {(status === 'expired' || status === 'error') && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-rose-500/30 p-8 text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/40 flex items-center justify-center text-rose-400 mx-auto shadow-[0_0_25px_rgba(244,63,94,0.25)]">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">
                  {status === 'expired' ? 'Beam Session Expired' : 'Transfer Stopped'}
                </h3>
                <p className="text-xs text-slate-400">
                  {errorMessage || 'The ephemeral session has concluded and room data was erased.'}
                </p>
              </div>

              <button
                onClick={handleReset}
                className="inline-flex items-center gap-2 py-3 px-6 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Start Fresh Beam
              </button>
            </div>
          )}

          {/* Ephemeral Text / Chat Panel */}
          <ChatPanel
            messages={messages}
            currentRole="sender"
            onSendMessage={handleSendMessage}
            disabled={status === 'waiting' && transportMode === 'unknown'}
          />
        </div>
      )}

      {errorMessage && status === 'idle' && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Full-Window Drag & Drop Overlay */}
      {isWindowDragging && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="p-10 rounded-3xl border-2 border-dashed border-emerald-400 bg-emerald-500/10 text-center space-y-3 shadow-[0_0_50px_rgba(34,197,94,0.3)]">
            <UploadCloud className="w-16 h-16 text-emerald-400 animate-bounce mx-auto" />
            <h3 className="text-xl font-bold text-white">Drop your files anywhere to beam!</h3>
            <p className="text-xs text-slate-400 font-mono">Any format • Up to 10 GB • Zero login</p>
          </div>
        </div>
      )}
    </div>
  );
};
