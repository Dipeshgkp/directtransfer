import React, { useState, useRef, useEffect, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Download,
  File as FileIcon,
  Archive,
  CheckCircle,
  AlertCircle,
  RotateCcw,
  Camera,
  Eye,
  Key,
  Unlock,
  Flame,
  Volume2,
  VolumeX,
  X,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.js';
import { ChatPanel } from './ChatPanel.js';
import { QrScannerModal } from './QrScannerModal.js';
import { FilePreviewModal } from './FilePreviewModal.js';
import { TransferEngine } from '../lib/transferEngine.js';
import { importAesKey, decryptTextWithPassword, generateVerificationSas } from '../lib/crypto.js';
import {
  playTransferCompleteChime,
  sendDesktopNotification,
  requestNotificationPermission,
} from '../lib/notifications.js';
import {
  formatBytes,
  formatSpeed,
  formatEta,
  triggerFileDownload,
  bundleFilesAsZip,
  checkFileSafety,
} from '../lib/fileUtils.js';
import {
  ConnectionStatus,
  FileMetadata,
  ReceivedFile,
  TransferProgress,
  TransportMode,
  ChatMessage,
} from '../types.js';
import { Card } from './ui/Card.js';
import { Button } from './ui/Button.js';
import { OtpInput } from './ui/OtpInput.js';
import { StatStrip } from './ui/StatStrip.js';
import { Switch } from './ui/Switch.js';
import { useToast } from './ui/Toast.js';

interface ReceiverViewProps {
  initialCode?: string;
  initialKey?: string;
}

export const ReceiverView: React.FC<ReceiverViewProps> = ({
  initialCode = '',
  initialKey = '',
}) => {
  const [otpCode, setOtpCode] = useState<string>(() => {
    return initialCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  });

  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [transportMode, setTransportMode] = useState<TransportMode>('unknown');
  const [expiresAt, setExpiresAt] = useState<number | undefined>();
  const [filesMeta, setFilesMeta] = useState<FileMetadata[]>([]);
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFile[]>([]);
  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Default autoDownload to true (automatically download received files upon completion)
  const [autoDownload, setAutoDownload] = useState<boolean>(true);
  const [isTransferApproved, setIsTransferApproved] = useState<boolean>(false);
  const [sasCode, setSasCode] = useState<string>('');
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Password Unlock Gate State
  const [requiresPassword, setRequiresPassword] = useState<boolean>(false);
  const [passwordMeta, setPasswordMeta] = useState<any>(null);
  const [unlockPassword, setUnlockPassword] = useState<string>('');
  const [passwordError, setPasswordError] = useState<string>('');
  const [isUnlocking, setIsUnlocking] = useState<boolean>(false);
  const [isSelfDestructArm, setIsSelfDestructArm] = useState<boolean>(false);
  const [isSelfDestructed, setIsSelfDestructed] = useState<boolean>(false);

  // Sound Chime State
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [storageMode, setStorageMode] = useState<'opfs' | 'memory' | null>(null);

  // File Preview & Scanner State
  const [previewFile, setPreviewFile] = useState<ReceivedFile | null>(null);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);

  const socketRef = useRef<Socket | null>(null);
  const engineRef = useRef<TransferEngine | null>(null);
  const wakeLockRef = useRef<any>(null);
  const statusRef = useRef<ConnectionStatus>('idle');
  const totalExpectedBytesRef = useRef<number>(0);
  const autoDownloadRef = useRef<boolean>(true);
  const isMutedRef = useRef<boolean>(false);
  const { showToast } = useToast();

  useEffect(() => {
    autoDownloadRef.current = autoDownload;
    isMutedRef.current = isMuted;
  }, [autoDownload, isMuted]);

  useEffect(() => {
    statusRef.current = status;
    if (status === 'connecting' || status === 'connected' || (filesMeta.length > 0 && !isTransferApproved)) {
      if (typeof window !== 'undefined' && window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [status, filesMeta.length, isTransferApproved]);

  // Tab-close safeguard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (statusRef.current === 'transferring' || statusRef.current === 'connected') {
        e.preventDefault();
        e.returnValue = 'Transfer is actively downloading. Leaving will cancel the download.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const acquireWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
      }
    } catch {}
  };

  const releaseWakeLock = () => {
    try {
      if (wakeLockRef.current) {
        wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {}
  };

  const startReceiving = useCallback(
    async (code: string, providedRawKey?: string) => {
      const cleanCode = code.trim().toUpperCase();
      if (cleanCode.length !== 6) return;

      if (typeof window !== 'undefined' && window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      try {
        setStatus('connecting');
        setErrorMessage('');
        setPasswordError('');

        const serverUrl = window.location.origin;
        const socket = io(serverUrl, {
          transports: ['websocket', 'polling'],
          timeout: 10000,
        });
        socketRef.current = socket;

        socket.on('connect_error', (err) => {
          console.error('Signaling connection error:', err);
          setErrorMessage('Failed to connect to signaling network. Verify connection.');
          setStatus('idle');
          showToast('Signaling connection failed', 'error');
        });

        let encryptionKey: CryptoKey | null = null;
        if (providedRawKey) {
          try {
            encryptionKey = await importAesKey(providedRawKey);
          } catch (e) {
            console.error('Failed to import direct key:', e);
          }
        }

        const engine = new TransferEngine({
          socket,
          roomId: '',
          isSender: false,
          encryptionKey: encryptionKey || undefined,
          onStatusChange: (newStatus, mode) => {
            setStatus(newStatus);
            setTransportMode(mode);
            if (newStatus === 'transferring') {
              acquireWakeLock();
            } else if (newStatus === 'completed') {
              releaseWakeLock();
              if (!isMutedRef.current) {
                playTransferCompleteChime();
              }
              sendDesktopNotification('DirectTransfer — Transfer Complete!', {
                body: 'All files downloaded and verified.',
              });
              showToast('Download complete and verified!', 'success');
            } else if (newStatus === 'error' || newStatus === 'expired') {
              releaseWakeLock();
            }
          },
          onProgress: (p) => {
            setProgress(p);
          },
          onFileComplete: (file: ReceivedFile) => {
            setReceivedFiles((prev) => [...prev, file]);
            if (autoDownloadRef.current) {
              triggerFileDownload(file.blob, file.name);
            }
          },
          onChatMessage: (msg) => {
            setMessages((prev) => [...prev, msg]);
          },
          onStorageMode: (mode) => {
            setStorageMode(mode);
          },
          onError: (err) => {
            setErrorMessage(err);
            showToast(err, 'error');
          },
        });
        engineRef.current = engine;

        const receiverPublicKey = await engine.initEcdh();

        socket.on('peer-disconnected', () => {
          showToast('Sender disconnected', 'info');
          if (statusRef.current === 'transferring') {
            setErrorMessage('Sender disconnected before transfer completed.');
            setStatus('error');
          }
        });

        socket.emit(
          'join-room',
          {
            otp: cleanCode,
            receiverPublicKey,
            hasKeyFromHash: !!encryptionKey,
          },
          async (res: any) => {
            if (!res || !res.success) {
              setErrorMessage(res?.error || 'Failed to join room. Verify code.');
              setStatus('idle');
              showToast(res?.error || 'Room not found', 'error');
              return;
            }

            setExpiresAt(res.expiresAt);
            setFilesMeta(res.filesMeta || []);
            engine.setRoomId(res.roomId);

            // S2 Item 4: Generate Short Authentication String (SAS)
            const sas = await generateVerificationSas(res.roomId + cleanCode);
            setSasCode(sas);

            if (res.selfDestruct) {
              setIsSelfDestructArm(true);
            }

            const totalExpected = (res.filesMeta || []).reduce((acc: number, f: any) => acc + (f.size || 0), 0);
            totalExpectedBytesRef.current = totalExpected;

            if (res.isPasswordProtected && res.passwordMeta) {
              setRequiresPassword(true);
              setPasswordMeta(res.passwordMeta);
              return;
            }

            if (!encryptionKey && res.senderPublicKey) {
              await engine.handlePeerPublicKey(res.senderPublicKey);
            }

            setStatus('connected');

            // S6 Item 1: If text-only (zero files), auto-approve; if files exist, require explicit approval
            if (!res.filesMeta || res.filesMeta.length === 0) {
              setIsTransferApproved(true);
              await engine.startWebRtc();
              socket.emit('receiver-ready', { roomId: res.roomId });
            } else {
              setIsTransferApproved(false);
            }
          }
        );

        socket.on('room-self-destructed', () => {
          setIsSelfDestructed(true);
          showToast('Room memory purged by sender', 'info');
        });

        requestNotificationPermission();
      } catch (err: any) {
        setErrorMessage(err.message || 'Connection error.');
        setStatus('idle');
        showToast(err.message || 'Connection error', 'error');
      }
    },
    [showToast]
  );

  const handleApproveTransfer = async () => {
    if (!engineRef.current || !socketRef.current) return;
    try {
      setIsTransferApproved(true);
      await engineRef.current.startWebRtc();
      socketRef.current.emit('receiver-ready', { roomId: engineRef.current.roomId });
      showToast('Transfer accepted. Streaming files...', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to start stream', 'error');
    }
  };

  const handleDeclineTransfer = () => {
    if (socketRef.current && engineRef.current?.roomId) {
      socketRef.current.emit('cancel-transfer', {
        roomId: engineRef.current.roomId,
        reason: 'Transfer declined by receiver',
      });
    }
    if (engineRef.current) {
      engineRef.current.destroy();
    }
    setStatus('idle');
    setFilesMeta([]);
    setIsTransferApproved(false);
    showToast('Transfer declined.', 'info');
  };

  const handleUnlockWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword.trim() || !passwordMeta || !engineRef.current) return;

    try {
      setIsUnlocking(true);
      setPasswordError('');

      const decryptedBase64Key = await decryptTextWithPassword(
        unlockPassword.trim(),
        passwordMeta.ciphertext,
        passwordMeta.salt,
        passwordMeta.iv
      );
      const aesKey = await importAesKey(decryptedBase64Key);

      engineRef.current.setEncryptionKey(aesKey);
      setRequiresPassword(false);
      showToast('Password verified! Decrypting stream...', 'success');

      if (socketRef.current && engineRef.current.roomId) {
        socketRef.current.emit('password-unlocked', {
          roomId: engineRef.current.roomId,
        });
      }
    } catch {
      setPasswordError('Incorrect password. Please re-check and try again.');
      showToast('Incorrect password', 'error');
      if (socketRef.current && engineRef.current?.roomId) {
        socketRef.current.emit('failed-room-attempt', {
          roomId: engineRef.current.roomId,
        });
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  useEffect(() => {
    if (initialCode && status === 'idle') {
      const clean = initialCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
      if (clean.length === 6) {
        startReceiving(initialCode, initialKey);
      }
    }
  }, [initialCode, initialKey, startReceiving, status]);

  const handleDownloadAllZip = async () => {
    if (receivedFiles.length === 0 || isZipping) return;
    try {
      setIsZipping(true);
      const zipBlob = await bundleFilesAsZip(receivedFiles);
      const zipFilename = `directtransfer_bundle_${new Date().toISOString().slice(0, 10)}.zip`;
      triggerFileDownload(zipBlob, zipFilename);
      showToast('Downloaded ZIP bundle!', 'success');
    } catch (err) {
      console.error('Failed to bundle ZIP:', err);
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

  const handleQrScanSuccess = (scannedUrl: string) => {
    try {
      const url = new URL(scannedUrl);
      const codeParam = url.searchParams.get('code');
      const hash = url.hash;
      let keyParam = '';
      if (hash && hash.includes('key=')) {
        const match = hash.match(/key=([^&]+)/);
        if (match && match[1]) keyParam = match[1];
      }

      if (codeParam) {
        const clean = codeParam.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
        setOtpCode(clean);
        startReceiving(clean, keyParam);
      }
    } catch {
      const clean = scannedUrl.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
      if (clean.length === 6) {
        setOtpCode(clean);
        startReceiving(clean);
      }
    }
  };

  const handleReset = () => {
    engineRef.current?.destroy();
    socketRef.current?.disconnect();
    setOtpCode('');
    setStatus('idle');
    setTransportMode('unknown');
    setExpiresAt(undefined);
    setFilesMeta([]);
    setReceivedFiles([]);
    setProgress(null);
    setMessages([]);
    setErrorMessage('');
    setRequiresPassword(false);
    setPasswordMeta(null);
    setUnlockPassword('');
    setIsSelfDestructed(false);
  };

  return (
    <div className="w-full space-y-4">
      <Card variant="normal" enableSpotlight={true} className="w-full min-h-[460px] sm:min-h-[500px] lg:min-h-[520px] flex flex-col justify-between p-5 sm:p-7 xl:p-8">
        {/* Card Header & Integrated Status */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#06b6d4]" />
            <span className="text-xs font-semibold text-text-1 uppercase tracking-wider">
              {status === 'idle' ? 'Receiver Node' : 'Receiving Stream'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-text-3 font-mono">
            <span>Zero-Login</span>
            <span>·</span>
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="text-text-3 hover:text-text-1 p-1 transition-colors cursor-pointer"
              title={isMuted ? 'Sound Muted' : 'Sound Enabled'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-text-muted" /> : <Volume2 className="w-3.5 h-3.5 text-cyan-400" />}
            </button>
          </div>
        </div>

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="mb-4 p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Password Unlock Screen */}
        {requiresPassword && (
          <div className="space-y-4 text-center py-2 animate-enter">
            <div className="w-12 h-12 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto shadow-elevation-sm">
              <Key className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-text-1">Password Protected Beam</h3>
              <p className="text-xs text-text-3 mt-1">
                Enter the password set by the sender to decrypt files
              </p>
            </div>

            <form onSubmit={handleUnlockWithPassword} className="space-y-3.5 max-w-xs mx-auto">
              <input
                type="password"
                placeholder="Enter password..."
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-md bg-bg-1 border border-border-strong focus:border-amber-400 text-sm text-text-1 placeholder-text-muted outline-none text-center font-mono tracking-wider transition-all"
              />

              {passwordError && (
                <p className="text-xs text-rose-400">{passwordError}</p>
              )}

              <Button
                variant="primary"
                size="md"
                className="w-full bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold"
                disabled={!unlockPassword.trim() || isUnlocking}
                type="submit"
                icon={<Unlock className="w-4 h-4" />}
              >
                {isUnlocking ? 'Decrypting...' : 'Unlock & Download'}
              </Button>
            </form>
          </div>
        )}

        {/* Idle Code Entry Stage */}
        {status === 'idle' && !requiresPassword && (
          <div className="space-y-6 text-center">
            <div>
              <h3 className="text-base font-bold text-text-1">Enter 6-Digit Transfer Code</h3>
              <p className="text-xs text-text-3 mt-0.5">
                Type the room code shown on the sender screen
              </p>
            </div>

            {/* Accessible 6-Tile OtpInput Primitive */}
            <OtpInput
              value={otpCode}
              onChange={(val) => setOtpCode(val)}
              onComplete={(code) => startReceiving(code, initialKey)}
              disabled={status !== 'idle'}
            />

            {/* Primary Action Buttons: Connect via Code or Scan Camera QR */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <Button
                variant="primary"
                size="lg"
                className="w-full whitespace-nowrap inline-flex items-center justify-center gap-2"
                disabled={otpCode.length !== 6}
                onClick={() => startReceiving(otpCode, initialKey)}
                icon={<Download className="w-4 h-4" />}
              >
                <span>Connect & Download</span>
              </Button>

              <Button
                variant="secondary"
                size="lg"
                className="w-full whitespace-nowrap inline-flex items-center justify-center gap-2"
                onClick={() => setIsQrScannerOpen(true)}
                icon={<Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
              >
                <span>Scan QR Code</span>
              </Button>
            </div>
          </div>
        )}

        {/* Pre-Download Approval Stage (S6 Item 1: Mandatory Consent Screen) */}
        {status !== 'idle' && !requiresPassword && !isTransferApproved && filesMeta.length > 0 && (
          <div className="space-y-4 animate-enter py-1">
            <div className="p-3.5 rounded-xl bg-surface-raised border border-cyan-500/20 text-center space-y-2">
              <div className="flex items-center justify-center gap-2 text-cyan-400">
                <ShieldCheck className="w-5 h-5 text-cyan-400" />
                <span className="text-xs font-bold uppercase tracking-wider">Incoming Transfer Request</span>
              </div>
              <p className="text-xs text-text-3">
                Peer wants to transfer <strong className="text-text-1">{filesMeta.length} file{filesMeta.length > 1 ? 's' : ''}</strong> ({formatBytes(totalExpectedBytesRef.current)}). Inspect before accepting:
              </p>
              {sasCode && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 font-mono text-xs font-semibold">
                  <span>SAS Security Code:</span>
                  <strong className="tracking-wider text-text-1">{sasCode}</strong>
                </div>
              )}
            </div>

            {/* File Safety List */}
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
              {filesMeta.map((file, idx) => {
                const safety = checkFileSafety(file.name);
                return (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                      safety.isDangerous
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-surface-raised border-border-subtle text-text-1'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate mr-2">
                      {safety.isDangerous ? (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                      )}
                      <div className="truncate">
                        <span className="font-medium truncate block">{file.name}</span>
                        <div className="text-[10px] text-text-3 font-mono flex items-center gap-2">
                          <span>{formatBytes(file.size)}</span>
                          {safety.isDangerous && (
                            <span className="text-amber-400 font-semibold">{safety.reason}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {safety.isDangerous ? (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
                        Executable
                      </span>
                    ) : (
                      <span className="text-emerald-400 text-[10px] font-mono shrink-0">
                        Verified
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Consent Action Buttons */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                onClick={handleApproveTransfer}
              >
                <span>Accept & Download</span>
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="w-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:border-rose-700 dark:hover:text-rose-300 shadow-sm"
                onClick={handleDeclineTransfer}
              >
                <span>Decline</span>
              </Button>
            </div>
          </div>
        )}

        {/* Active Receiving Stage (After Consent) */}
        {status !== 'idle' && !requiresPassword && (isTransferApproved || filesMeta.length === 0) && (
          <div className="space-y-5 animate-enter">
            <StatusBadge
              status={status}
              mode={transportMode}
              expiresAt={expiresAt}
              onExpire={() => setStatus('expired')}
            />

            {sasCode && (
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-[11px] font-mono flex items-center gap-1.5" title="Short Authentication String to verify MITM protection">
                  <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" /> SAS Code: {sasCode}
                </span>
              </div>
            )}

            {isSelfDestructArm && (
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-400" /> Self-Destruct Active (Room will wipe upon download)
                </span>
              </div>
            )}

            {/* Progress Bar & Telemetry */}
            {filesMeta.length > 0 && (status === 'transferring' || status === 'connecting' || (status === 'connected' && filesMeta.length > 0)) && (
              <div className="space-y-4 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-1 font-medium truncate max-w-[220px]">
                    {progress ? progress.activeFileName : 'Establishing stream connection...'}
                  </span>
                  <span className="font-mono text-cyan-400 font-bold text-base tabular-nums">
                    {progress ? `${progress.percent}%` : '0%'}
                  </span>
                </div>

                {/* Progress bar with smooth transform scaleX */}
                <div className="relative w-full h-2.5 bg-bg-1 rounded-full overflow-hidden border border-border-strong">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 rounded-full transition-transform duration-state ease-out-custom shadow-[0_0_12px_rgba(6,182,212,0.5)] origin-left"
                    style={{ transform: `scaleX(${(progress?.percent || 0) / 100})` }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-progress-shimmer pointer-events-none" />
                </div>

                {progress && (
                  <StatStrip
                    stats={[
                      {
                        label: 'Speed',
                        value: formatSpeed(progress.speedBytesPerSec),
                      },
                      {
                        label: 'Received',
                        value: formatBytes(progress.transferredBytes),
                        subvalue: `of ${formatBytes(totalExpectedBytesRef.current)}`,
                      },
                      {
                        label: 'Estimated Time',
                        value: formatEta(progress.etaSeconds),
                      },
                    ]}
                  />
                )}
              </div>
            )}

            {/* Files Manifest & Auto-Download Switch */}
            {filesMeta.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-border-subtle">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-text-1">
                    Files ({receivedFiles.length} of {filesMeta.length})
                  </span>

                  <div className="flex items-center gap-3">
                    <Switch
                      checked={autoDownload}
                      onChange={setAutoDownload}
                      label="Auto-download"
                      color="cyan"
                    />

                    {receivedFiles.length > 1 && status === 'completed' && (
                      <Button
                        variant="cyan"
                        size="sm"
                        icon={<Archive className="w-3 h-3" />}
                        disabled={isZipping}
                        onClick={handleDownloadAllZip}
                      >
                        {isZipping ? 'Zipping...' : 'ZIP All'}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1 custom-scrollbar">
                  {filesMeta.map((meta, idx) => {
                    const received = receivedFiles.find((rf) => rf.name === meta.name || rf.size === meta.size);
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2 rounded-md bg-surface-raised border border-border-subtle text-xs hover:border-border-strong transition-all"
                      >
                        <div className="flex items-center gap-2.5 truncate mr-2">
                          <FileIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <div className="truncate">
                            <span className="text-text-1 font-medium truncate block">{meta.name}</span>
                            <div className="text-text-3 font-mono text-[10px] flex items-center gap-2">
                              <span>{formatBytes(meta.size)}</span>
                              {meta.relativePath && meta.relativePath !== meta.name && (
                                <span className="text-text-muted truncate">📁 {meta.relativePath}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {received ? (
                            <>
                              <button
                                onClick={() => setPreviewFile(received)}
                                className="p-1.5 rounded-md bg-surface hover:bg-slate-100 dark:hover:bg-slate-800 text-text-3 hover:text-text-1 border border-border-subtle transition-colors cursor-pointer"
                                title="Preview File"
                              >
                                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                              </button>
                              <button
                                onClick={() => triggerFileDownload(received.blob, received.name)}
                                className="p-1.5 rounded-md bg-surface hover:bg-slate-100 dark:hover:bg-slate-800 text-text-3 hover:text-text-1 border border-border-subtle transition-colors cursor-pointer"
                                title="Download File"
                              >
                                <Download className="w-3.5 h-3.5 text-emerald-400" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] text-cyan-400 font-mono animate-pulse">
                              {status === 'transferring' ? 'Streaming...' : 'Waiting...'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Storage Fallback Note if device doesn't support OPFS */}
            {storageMode === 'memory' && (status === 'transferring' || status === 'connected') && (
              <p className="text-[11px] text-amber-400/80 text-center">
                Device storage: RAM buffering (OPFS stream not supported by this browser).
              </p>
            )}

            {/* Cancel Transfer Action */}
            {status !== 'completed' && status !== 'error' && status !== 'expired' && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.cancelTransfer('Transfer cancelled by receiver');
                    handleReset();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 hover:bg-rose-100 hover:border-rose-300 dark:hover:bg-rose-950/50 transition-colors cursor-pointer shadow-sm"
                >
                  <X className="w-4 h-4" />
                  <span>Cancel Transfer</span>
                </button>
              </div>
            )}

            {/* Completion Screen */}
            {status === 'completed' && (
              <div className="text-center space-y-3 py-2 animate-enter">
                <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-text-1">
                    {isSelfDestructed ? 'Session Self-Destructed' : 'Transfer Complete!'}
                  </h4>
                  <p className="text-xs text-text-3 mt-0.5">
                    {isSelfDestructed
                      ? 'Download confirmed. The ephemeral room was permanently purged from RAM.'
                      : 'Files decrypted and ready. Session safely closed.'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleReset}
                >
                  Receive Another Beam
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Ephemeral Text / Chat Panel */}
      {status !== 'idle' && !requiresPassword && (
        <ChatPanel
          messages={messages}
          currentRole="receiver"
          onSendMessage={handleSendMessage}
          disabled={status === 'error' || status === 'expired'}
        />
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
