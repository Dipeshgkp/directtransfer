import React, { useState, useRef, useEffect, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Download,
  File as FileIcon,
  Archive,
  CheckCircle,
  AlertCircle,
  KeyRound,
  RotateCcw,
  ArrowRight,
  MessageSquare,
  Camera,
  Eye,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.js';
import { ChatPanel } from './ChatPanel.js';
import { AdminVaultDashboard } from './AdminVaultDashboard.js';
import { NoteDropComposer } from './NoteDropComposer.js';
import { QrScannerModal } from './QrScannerModal.js';
import { FilePreviewModal } from './FilePreviewModal.js';
import { TransferEngine } from '../lib/transferEngine.js';
import { importAesKey } from '../lib/crypto.js';
import {
  formatBytes,
  formatSpeed,
  formatEta,
  triggerFileDownload,
  bundleFilesAsZip,
} from '../lib/fileUtils.js';
import {
  ConnectionStatus,
  FileMetadata,
  ReceivedFile,
  TransferProgress,
  TransportMode,
  ChatMessage,
} from '../types.js';

interface ReceiverViewProps {
  initialCode?: string;
  initialKey?: string;
}

export const ReceiverView: React.FC<ReceiverViewProps> = ({
  initialCode = '',
  initialKey = '',
}) => {
  const [digits, setDigits] = useState<string[]>(() => {
    const arr = ['', '', '', '', '', ''];
    if (initialCode) {
      const clean = initialCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
      for (let i = 0; i < clean.length; i++) arr[i] = clean[i];
    }
    return arr;
  });

  const [showVault, setShowVault] = useState<boolean>(false);
  const [showDropComposer, setShowDropComposer] = useState<boolean>(false);

  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [transportMode, setTransportMode] = useState<TransportMode>('unknown');
  const [expiresAt, setExpiresAt] = useState<number | undefined>();
  const [filesMeta, setFilesMeta] = useState<FileMetadata[]>([]);
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFile[]>([]);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [autoDownload, setAutoDownload] = useState<boolean>(true);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [previewFile, setPreviewFile] = useState<ReceivedFile | null>(null);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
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

  // Clean up
  useEffect(() => {
    return () => {
      releaseWakeLock();
      engineRef.current?.destroy();
      socketRef.current?.disconnect();
    };
  }, []);

  const handleDigitChange = (index: number, val: string) => {
    const char = val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-1);
    const newDigits = [...digits];
    newDigits[index] = char;
    setDigits(newDigits);
    setErrorMessage('');

    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    const currentCode = newDigits.join('').toUpperCase();
    if (currentCode.length === 6) {
      if (currentCode === 'Y1234Y') {
        setShowVault(true);
        return;
      }
      if (currentCode === 'D1234D') {
        setShowDropComposer(true);
        return;
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);
    if (!pasted) return;

    const newDigits = [...digits];
    for (let i = 0; i < pasted.length; i++) {
      newDigits[i] = pasted[i];
    }
    setDigits(newDigits);

    const nextIndex = Math.min(5, pasted.length);
    inputRefs.current[nextIndex]?.focus();

    const currentCode = newDigits.join('').toUpperCase();
    if (currentCode.length === 6) {
      if (currentCode === 'Y1234Y') {
        setShowVault(true);
        return;
      }
      if (currentCode === 'D1234D') {
        setShowDropComposer(true);
        return;
      }
    }
  };

  const startReceiving = useCallback(async (otpCode: string, hashKey?: string) => {
    const cleanOtp = otpCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

    if (cleanOtp === 'Y1234Y') {
      setShowVault(true);
      return;
    }
    if (cleanOtp === 'D1234D') {
      setShowDropComposer(true);
      return;
    }

    if (cleanOtp.length !== 6) {
      setErrorMessage('Please enter the full 6-character code.');
      return;
    }

    try {
      setStatus('connecting');
      setErrorMessage('');

      let importedKey: CryptoKey | undefined;
      if (hashKey) {
        try {
          importedKey = await importAesKey(hashKey);
        } catch {
          console.warn('Could not import key from hash; falling back to ECDH');
        }
      }

      const serverUrl = window.location.origin;
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      const engine = new TransferEngine({
        socket,
        roomId: '',
        isSender: false,
        encryptionKey: importedKey,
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
        onFilesMeta: (meta) => {
          setFilesMeta(meta);
        },
        onFileComplete: (receivedFile) => {
          setReceivedFiles((prev) => [...prev, receivedFile]);
          if (autoDownload) {
            triggerFileDownload(receivedFile.blob, receivedFile.name);
          }
        },
        onAllTransfersComplete: (allFiles) => {
          setReceivedFiles(allFiles);
          setStatus('completed');
        },
        onChatMessage: (msg) => {
          setMessages((prev) => [...prev, msg]);
        },
        onError: (err) => {
          setErrorMessage(err);
        },
      });
      engineRef.current = engine;

      // Generate ECDH public key for fallback manual OTP joins if hashKey is not present
      let receiverPubKey: string | undefined;
      if (!importedKey) {
        receiverPubKey = await engine.initEcdh();
      }

      // Join room via OTP
      socket.emit('join-room', {
        otp: cleanOtp,
        receiverPublicKey: receiverPubKey,
        hasKeyFromHash: !!importedKey,
      }, async (res: any) => {
        if (!res || !res.success) {
          if (res?.error === 'DROP_CODE_TRIGGER') {
            setShowDropComposer(true);
            setStatus('idle');
            return;
          }
          if (res?.error === 'VAULT_CODE_TRIGGER') {
            setShowVault(true);
            setStatus('idle');
            return;
          }
          setErrorMessage(res?.error || 'Failed to connect with room.');
          setStatus('idle');
          return;
        }

        engine.setRoomId(res.roomId);
        if (res.expiresAt) setExpiresAt(res.expiresAt);
        if (res.filesMeta) setFilesMeta(res.filesMeta);
        if (res.chatMessages && Array.isArray(res.chatMessages)) {
          setMessages(res.chatMessages);
        }

        // If ECDH key agreement needed
        if (!importedKey && res.senderPublicKey) {
          await engine.handlePeerPublicKey(res.senderPublicKey);
        }

        // Start WebRTC receiver negotiation
        await engine.startWebRtc();
      });

      socket.on('peer-disconnected', () => {
        if (statusRef.current !== 'completed') {
          setStatus('error');
          setErrorMessage('Sender disconnected.');
        }
      });

      socket.on('ttl-extended', (data: { expiresAt: number }) => {
        if (data?.expiresAt) setExpiresAt(data.expiresAt);
      });

      socket.on('room-expired', () => {
        setStatus('expired');
      });

    } catch (err: any) {
      setErrorMessage(err.message || 'Connection initialization failed');
      setStatus('idle');
    }
  }, [autoDownload, status]);

  // Auto connect if initialCode is provided in URL
  useEffect(() => {
    if (initialCode && initialCode.length === 6 && status === 'idle') {
      const codeUpper = initialCode.toUpperCase();
      if (codeUpper === 'Y1234Y') {
        setShowVault(true);
      } else if (codeUpper === 'D1234D') {
        setShowDropComposer(true);
      } else {
        startReceiving(initialCode, initialKey);
      }
    }
  }, [initialCode, initialKey, startReceiving, status]);

  const handleDownloadAllZip = async () => {
    if (receivedFiles.length === 0 || isZipping) return;
    try {
      setIsZipping(true);
      const zipBlob = await bundleFilesAsZip(receivedFiles);
      triggerFileDownload(zipBlob, `DropBeam_Batch_${Date.now()}.zip`);
    } catch (err: any) {
      setErrorMessage('Failed to create ZIP bundle: ' + err.message);
    } finally {
      setIsZipping(false);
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

  const handleQrScanSuccess = (scannedCode: string, scannedKey?: string) => {
    const clean = scannedCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < clean.length; i++) newDigits[i] = clean[i];
    setDigits(newDigits);
    startReceiving(clean, scannedKey);
  };

  const handleReset = () => {
    engineRef.current?.destroy();
    socketRef.current?.disconnect();
    setDigits(['', '', '', '', '', '']);
    setStatus('idle');
    setTransportMode('unknown');
    setFilesMeta([]);
    setReceivedFiles([]);
    setProgress(null);
    setMessages([]);
    setErrorMessage('');
  };

  const fullOtp = digits.join('').toUpperCase();

  if (showVault) {
    return (
      <AdminVaultDashboard
        authCode="Y1234Y"
        onClose={() => {
          setShowVault(false);
          setDigits(['', '', '', '', '', '']);
        }}
      />
    );
  }

  if (showDropComposer) {
    return (
      <NoteDropComposer
        onClose={() => {
          setShowDropComposer(false);
          setDigits(['', '', '', '', '', '']);
        }}
      />
    );
  }

  return (
    <div className="w-full max-w-xl mx-auto space-y-6">
      {/* Input Stage */}
      {status === 'idle' && (
        <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 p-6 sm:p-10 space-y-8 shadow-2xl text-center">
          <div className="space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mx-auto shadow-[0_0_20px_rgba(6,182,212,0.15)]">
              <KeyRound className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Enter 6-Character Transfer Code</h2>
            <p className="text-xs text-slate-400">
              Generated by the mobile sender device. No login or installation needed.
            </p>
          </div>

          {/* 6-box OTP Input */}
          <div className="flex justify-center items-center gap-2 sm:gap-3" onPaste={handlePaste}>
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => (inputRefs.current[index] = el)}
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                className={`w-11 h-14 sm:w-14 sm:h-16 text-center text-2xl sm:text-3xl font-mono font-bold rounded-2xl bg-slate-950 border transition-all duration-200 outline-none uppercase ${
                  digit
                    ? 'border-emerald-500 text-emerald-400 shadow-[0_0_15px_rgba(34,197,94,0.2)]'
                    : 'border-slate-800 text-white focus:border-cyan-500/70 focus:shadow-[0_0_15px_rgba(6,182,212,0.2)]'
                }`}
              />
            ))}
          </div>

          <div className="space-y-3">
            <button
              onClick={() => startReceiving(fullOtp, initialKey)}
              disabled={fullOtp.length !== 6}
              className={`w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl font-semibold text-sm transition-all ${
                fullOtp.length === 6
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-[0_0_25px_rgba(6,182,212,0.35)] active:scale-[0.99] cursor-pointer font-bold'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
              }`}
            >
              Connect & Receive Files
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-800"></div>
              <span className="flex-shrink mx-3 text-[10px] uppercase tracking-widest text-slate-500 font-mono">OR</span>
              <div className="flex-grow border-t border-slate-800"></div>
            </div>

            <button
              type="button"
              onClick={() => setIsQrScannerOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-xs text-slate-300 hover:text-white bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/50 transition-all cursor-pointer shadow-md"
            >
              <Camera className="w-4 h-4 text-cyan-400" />
              Scan QR Code with Camera
            </button>
          </div>
        </div>
      )}

      {/* Connected / Transferring / Completed Stages */}
      {status !== 'idle' && (
        <div className="space-y-6">
          <StatusBadge
            status={status}
            mode={transportMode}
            expiresAt={expiresAt}
            onExpire={() => setStatus('expired')}
          />

          {/* Files Header & Auto-download Toggle */}
          {filesMeta.length > 0 ? (
            <div className="bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 p-4 flex items-center justify-between">
              <div className="text-xs text-slate-300">
                Incoming files: <strong className="text-white font-semibold">{filesMeta.length}</strong>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoDownload}
                  onChange={(e) => setAutoDownload(e.target.checked)}
                  className="rounded border-slate-700 text-emerald-500 focus:ring-0 focus:ring-offset-0 bg-slate-800 cursor-pointer"
                />
                <span>Auto-download upon arrival</span>
              </label>
            </div>
          ) : (
            <div className="bg-slate-900/60 backdrop-blur-md rounded-2xl border border-cyan-500/30 p-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-white">Direct Text Beam Active</h4>
                <p className="text-[11px] text-slate-400">Mobile user connected to communicate in real time without files. Use the chat panel below.</p>
              </div>
            </div>
          )}

          {/* Transfer Progress Bar */}
          {filesMeta.length > 0 && (status === 'transferring' || status === 'connecting' || (status === 'connected' && filesMeta.length > 0)) && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 p-6 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 truncate max-w-[200px]">
                  {progress ? `Receiving ${progress.activeFileName}` : 'Establishing beam connection...'}
                </span>
                <span className="font-mono text-cyan-400 font-bold text-base">
                  {progress ? `${progress.percent}%` : '0%'}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 rounded-full transition-all duration-200 shadow-[0_0_12px_rgba(6,182,212,0.5)]"
                  style={{ width: `${progress?.percent || 0}%` }}
                />
              </div>

              {progress && (
                <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                    <span className="block text-slate-500 text-[10px] uppercase font-mono">Speed</span>
                    <span className="font-mono font-semibold text-white">
                      {formatSpeed(progress.speedBytesPerSec)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                    <span className="block text-slate-500 text-[10px] uppercase font-mono">Received</span>
                    <span className="font-mono font-semibold text-white">
                      {formatBytes(progress.transferredBytes)} / {formatBytes(progress.totalBytes)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/40 border border-slate-800">
                    <span className="block text-slate-500 text-[10px] uppercase font-mono">ETA</span>
                    <span className="font-mono font-semibold text-white">
                      {formatEta(progress.etaSeconds)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Received Files List & Actions (only if files were sent) */}
          {filesMeta.length > 0 && (
          <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileIcon className="w-4 h-4 text-cyan-400" />
                Files ({receivedFiles.length} of {filesMeta.length || '...'})
              </h3>

              {receivedFiles.length > 1 && status === 'completed' && (
                <button
                  onClick={handleDownloadAllZip}
                  disabled={isZipping}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 font-semibold text-xs shadow-[0_0_15px_rgba(34,197,94,0.3)] transition-all cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {isZipping ? 'Bundling ZIP...' : 'Download All as ZIP'}
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
              {filesMeta.map((meta, idx) => {
                const received = receivedFiles.find((rf) => rf.name === meta.name || rf.size === meta.size);
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-2xl bg-slate-800/40 border border-slate-700/50 text-xs"
                  >
                    <div className="flex items-center gap-3 truncate">
                      <div className="p-2 rounded-xl bg-slate-800 text-slate-300 shrink-0">
                        <FileIcon className="w-4 h-4 text-cyan-400" />
                      </div>
                      <div className="truncate">
                        <div className="text-white font-medium truncate">{meta.name}</div>
                        <div className="text-slate-500 font-mono text-[11px]">{formatBytes(meta.size)}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 ml-3 shrink-0">
                      {received ? (
                        <>
                          <button
                            onClick={() => setPreviewFile(received)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                            title="Preview File in Browser"
                          >
                            <Eye className="w-3.5 h-3.5 text-cyan-400" />
                            <span>View</span>
                          </button>
                          <button
                            onClick={() => triggerFileDownload(received.blob, received.name)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                            title="Save File"
                          >
                            <Download className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Save</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-cyan-400 font-mono animate-pulse">
                          {status === 'transferring' ? 'Streaming...' : 'Preparing beam...'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Completion Celebration / Reset */}
          {status === 'completed' && (
            <div className="bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-emerald-500/30 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto shadow-[0_0_20px_rgba(34,197,94,0.2)]">
                <CheckCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">Transfer Complete!</h4>
                <p className="text-xs text-slate-400">
                  Files decrypted in RAM and ready for download. Room destroyed.
                </p>
              </div>

              <button
                onClick={handleReset}
                className="inline-flex items-center gap-2 py-2.5 px-5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Receive Another Beam
              </button>
            </div>
          )}

          {/* Ephemeral Text / Chat Panel */}
          <ChatPanel
            messages={messages}
            currentRole="receiver"
            onSendMessage={handleSendMessage}
            disabled={status === 'error' || status === 'expired'}
          />
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* QR Camera Scanner Modal */}
      <QrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onScanSuccess={handleQrScanSuccess}
      />

      {/* In-Browser Document & Image Preview Modal */}
      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
};
