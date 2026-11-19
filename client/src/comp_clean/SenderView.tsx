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
  FolderPlus,
  Flame,
  Volume2,
  VolumeX,
  Send,
  MessageCircle,
  Key,
  Trash2,
  QrCode,
  ChevronDown,
  ChevronUp,
  Sparkles,
  SlidersHorizontal,
  X,
  ShieldCheck,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.js';
import { ChatPanel } from './ChatPanel.js';
import { ImageToPdfModal } from './ImageToPdfModal.js';
import { TransferEngine } from '../lib/transferEngine.js';
import {
  consumeStagedBeamFiles,
  subscribeToStagedBeamFiles,
} from '../tools/_shared/beamBridge.js';
import {
  generateAesKey,
  exportAesKey,
  encryptTextWithPassword,
  generateVerificationSas,
} from '../lib/crypto.js';
import {
  playTransferCompleteChime,
  sendDesktopNotification,
  requestNotificationPermission,
} from '../lib/notifications.js';
import { formatBytes, formatSpeed, formatEta } from '../lib/fileUtils.js';
import {
  ConnectionStatus,
  FileMetadata,
  TransferProgress,
  TransportMode,
  ChatMessage,
} from '../types.js';
import { Button } from './ui/Button.js';
import { Card } from './ui/Card.js';
import { Switch } from './ui/Switch.js';
import { StatStrip } from './ui/StatStrip.js';
import { useToast } from './ui/Toast.js';

const MAX_TOTAL_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB

// Recursive folder traversal helper for drag & drop
async function getFilesFromDataTransfer(dataTransfer: DataTransfer): Promise<File[]> {
  const files: File[] = [];
  const items = dataTransfer.items;

  if (items && items.length > 0 && 'webkitGetAsEntry' in items[0]) {
    const queue: { entry: any; path: string }[] = [];

    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry();
      if (entry) queue.push({ entry, path: '' });
    }

    while (queue.length > 0) {
      const { entry, path } = queue.shift()!;
      if (entry.isFile) {
        const file: File = await new Promise((resolve, reject) => {
          entry.file(
            (f: File) => {
              const rel = path ? `${path}/${f.name}` : f.name;
              (f as any).relativePath = rel;
              resolve(f);
            },
            (err: any) => reject(err)
          );
        });
        files.push(file);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const readAllEntries = async (): Promise<any[]> => {
          const all: any[] = [];
          while (true) {
            const batch: any[] = await new Promise((res, rej) => reader.readEntries(res, rej));
            if (!batch || batch.length === 0) break;
            all.push(...batch);
          }
          return all;
        };

        const entries = await readAllEntries();
        const currentPath = path ? `${path}/${entry.name}` : entry.name;
        for (const child of entries) {
          queue.push({ entry: child, path: currentPath });
        }
      }
    }

    if (files.length > 0) return files;
  }

  if (dataTransfer.files) {
    return Array.from(dataTransfer.files);
  }
  return [];
}

// Recursive directory reader for native showDirectoryPicker API
async function getFilesFromDirectoryHandle(
  dirHandle: any,
  path = ''
): Promise<File[]> {
  const files: File[] = [];
  const currentPath = path ? `${path}/${dirHandle.name}` : dirHandle.name;

  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      const file: File = await entry.getFile();
      (file as any).relativePath = `${currentPath}/${file.name}`;
      files.push(file);
    } else if (entry.kind === 'directory') {
      const subFiles = await getFilesFromDirectoryHandle(entry, currentPath);
      files.push(...subFiles);
    }
  }

  return files;
}

interface SenderViewProps {
  openPdfStudio?: boolean;
  onPdfStudioHandled?: () => void;
}

export const SenderView: React.FC<SenderViewProps> = ({
  openPdfStudio,
  onPdfStudioHandled,
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [totalSize, setTotalSize] = useState<number>(0);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [transportMode, setTransportMode] = useState<TransportMode>('unknown');
  const [otp, setOtp] = useState<string>('');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [showQrCode, setShowQrCode] = useState<boolean>(false);
  const [expiresAt, setExpiresAt] = useState<number | undefined>();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [sasCode, setSasCode] = useState<string>('');

  // Image to PDF studio state
  const [isImageToPdfOpen, setIsImageToPdfOpen] = useState<boolean>(false);
  const [pdfInitialImages, setPdfInitialImages] = useState<File[]>([]);
  const [showMergeChip, setShowMergeChip] = useState<boolean>(true);

  const [sendTab, setSendTab] = useState<'files' | 'text'>('files');
  const [textNoteInput, setTextNoteInput] = useState<string>('');

  // Progressive Options State
  const [showOptions, setShowOptions] = useState<boolean>(false);
  const [enablePassword, setEnablePassword] = useState<boolean>(false);
  const [customPassword, setCustomPassword] = useState<string>('');
  const [selfDestruct, setSelfDestruct] = useState<boolean>(false);
  const [isSelfDestructed, setIsSelfDestructed] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [progress, setProgress] = useState<TransferProgress | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isWindowDragging, setIsWindowDragging] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const engineRef = useRef<TransferEngine | null>(null);
  const wakeLockRef = useRef<any>(null);
  const statusRef = useRef<ConnectionStatus>('idle');
  const otpRef = useRef<string>('');
  const { showToast } = useToast();

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
      (folderInputRef.current as any).webkitdirectory = true;
      (folderInputRef.current as any).directory = true;
    }
  }, []);

  useEffect(() => {
    if (openPdfStudio) {
      setIsImageToPdfOpen(true);
      onPdfStudioHandled?.();
    }
  }, [openPdfStudio, onPdfStudioHandled]);

  useEffect(() => {
    statusRef.current = status;
    if (status === 'waiting' || status === 'connecting' || status === 'connected') {
      if (typeof window !== 'undefined' && window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [status]);

  useEffect(() => {
    otpRef.current = otp;
  }, [otp]);

  // Tab-close safeguard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (statusRef.current === 'transferring' || statusRef.current === 'connected') {
        e.preventDefault();
        e.returnValue = 'Transfer is actively in progress. Leaving will cancel the transfer.';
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

  // Window drag/drop listeners
  useEffect(() => {
    // Check if any tool staged files for direct in-memory beam transfer
    const staged = consumeStagedBeamFiles();
    if (staged && staged.length > 0) {
      appendFiles(staged);
    }
    const unsub = subscribeToStagedBeamFiles((incoming) => {
      if (incoming && incoming.length > 0) {
        appendFiles(incoming);
      }
    });

    const handlePaste = (e: ClipboardEvent) => {
      if (statusRef.current === 'idle' && e.clipboardData?.files) {
        appendFiles(Array.from(e.clipboardData.files));
      }
    };

    const handleWindowDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (statusRef.current === 'idle') setIsWindowDragging(true);
    };

    const handleWindowDragLeave = (e: DragEvent) => {
      if (e.clientX === 0 && e.clientY === 0) setIsWindowDragging(false);
    };

    const handleWindowDrop = async (e: DragEvent) => {
      e.preventDefault();
      setIsWindowDragging(false);
      if (statusRef.current === 'idle' && e.dataTransfer) {
        const extracted = await getFilesFromDataTransfer(e.dataTransfer);
        appendFiles(extracted);
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('dragleave', handleWindowDragLeave);
    window.addEventListener('drop', handleWindowDrop);

    return () => {
      unsub();
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('dragleave', handleWindowDragLeave);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, [files]);

  const appendFiles = (incoming: File[]) => {
    if (!incoming || incoming.length === 0) return;

    const merged = [...files, ...incoming];
    const newTotal = merged.reduce((acc, f) => acc + f.size, 0);

    if (newTotal > MAX_TOTAL_SIZE) {
      setErrorMessage(`Total size (${formatBytes(newTotal)}) exceeds 10 GB limit.`);
      showToast('10 GB size limit exceeded', 'error');
      return;
    }

    setErrorMessage('');
    setFiles(merged);
    setTotalSize(newTotal);
    setShowMergeChip(true);
  };

  const removeFile = (index: number) => {
    const updated = files.filter((_, i) => i !== index);
    setFiles(updated);
    setTotalSize(updated.reduce((acc, f) => acc + f.size, 0));
  };

  const handleFolderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFiles = e.target.files;
    if (rawFiles && rawFiles.length > 0) {
      const fileArray = Array.from(rawFiles);
      for (const f of fileArray) {
        (f as any).relativePath = f.webkitRelativePath || f.name;
      }
      appendFiles(fileArray);
      e.target.value = '';
    } else {
      showToast('The selected folder contains no readable files.', 'info');
      e.target.value = '';
    }
  };

  const handleAddFolderClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // 1. Try modern File System Access API (Chrome, Edge, Opera on Windows/macOS)
    if ('showDirectoryPicker' in window) {
      try {
        const dirHandle = await (window as any).showDirectoryPicker();
        if (!dirHandle) return;
        const extracted = await getFilesFromDirectoryHandle(dirHandle);
        if (extracted.length > 0) {
          appendFiles(extracted);
        } else {
          showToast('The selected folder is empty.', 'info');
        }
        return;
      } catch (err: any) {
        // User aborted/cancelled the picker dialog
        if (err.name === 'AbortError') return;
        console.warn('showDirectoryPicker failed, falling back to input:', err);
      }
    }

    // 2. Fallback for Firefox/Safari or if showDirectoryPicker throws
    if (folderInputRef.current) {
      folderInputRef.current.click();
    }
  };

  const handleBrowseFilesClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fileInputRef.current?.click();
  };

  const handleDropzoneClick = (e: React.MouseEvent) => {
    // Only open file selector if clicked on dropzone itself, not on buttons or inner interactive elements
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('a') || target.closest('input')) {
      return;
    }
    fileInputRef.current?.click();
  };

  const handleCreateRoom = useCallback(async (isTextOnly = false) => {
    if (!isTextOnly && files.length === 0) return;

    if (typeof window !== 'undefined' && window.scrollY > 80) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    try {
      setStatus('waiting');
      setErrorMessage('');

      const aesKey = await generateAesKey();
      const rawBase64Key = await exportAesKey(aesKey);

      let passwordMeta: any = undefined;
      if (enablePassword && customPassword.trim()) {
        passwordMeta = await encryptTextWithPassword(customPassword.trim(), rawBase64Key);
      }

      const serverUrl = window.location.origin;
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        timeout: 10000,
      });
      socketRef.current = socket;

      socket.on('connect_error', (err) => {
        console.error('Signaling connection error:', err);
        setErrorMessage('Failed to connect to signaling network. Retrying or verify network.');
        setStatus('error');
        showToast('Signaling network connection failed', 'error');
      });

      const filesToSend = isTextOnly ? [] : files;
      const filesMeta: FileMetadata[] = filesToSend.map((f, idx) => ({
        id: `${idx}-${f.name}`,
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
        lastModified: f.lastModified,
        relativePath: (f as any).relativePath || f.name,
      }));

      const engine = new TransferEngine({
        socket,
        roomId: '',
        isSender: true,
        encryptionKey: aesKey,
        onStatusChange: (newStatus, mode) => {
          setStatus(newStatus);
          setTransportMode(mode);
          if (newStatus === 'transferring') {
            acquireWakeLock();
          } else if (newStatus === 'completed') {
            releaseWakeLock();
            if (!isMuted) {
              playTransferCompleteChime();
            }
            sendDesktopNotification('DirectTransfer — Transfer Complete!', {
              body: 'Receiver has successfully downloaded the files.',
            });
            showToast('Transfer completed successfully!', 'success');
          } else if (newStatus === 'error' || newStatus === 'expired') {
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
          showToast(err, 'error');
        },
      });
      engine.setFilesToSend(filesToSend);
      engineRef.current = engine;

      const senderPublicKey = await engine.initEcdh();

      const createTimeout = setTimeout(() => {
        if (!otpRef.current && statusRef.current === 'waiting') {
          setErrorMessage('Room creation timed out. Signaling server did not respond.');
          setStatus('error');
          showToast('Room creation timed out', 'error');
        }
      }, 12000);

      socket.emit('create-room', {
        senderPublicKey,
        filesMeta: filesMeta.map(m => ({
          name: m.name,
          size: m.size,
          type: m.type,
          relativePath: m.relativePath,
        })),
        isPasswordProtected: enablePassword && !!customPassword.trim(),
        passwordMeta,
        selfDestruct,
      }, (res: any) => {
        clearTimeout(createTimeout);
        if (!res || !res.success) {
          setErrorMessage(res?.error || 'Failed to initialize ephemeral room.');
          setStatus('error');
          showToast('Failed to initialize room', 'error');
          return;
        }

        const roomOtp = res.otp;
        const roomExpires = res.expiresAt;
        setOtp(roomOtp);
        otpRef.current = roomOtp;
        setExpiresAt(roomExpires);
        showToast(`Room created! Code: ${roomOtp}`, 'info');

        const currentOrigin = window.location.origin;
        const receiverUrl = enablePassword && customPassword.trim()
          ? `${currentOrigin}/?code=${roomOtp}`
          : `${currentOrigin}/?code=${roomOtp}#key=${rawBase64Key}`;
        setQrUrl(receiverUrl);

        engine.setRoomId(res.roomId);

        socket.on('room-joined', async (data: { receiverPublicKey?: string; hasKeyFromHash?: boolean }) => {
          // S2 Item 4: Calculate Short Authentication String (SAS)
          const sas = await generateVerificationSas(res.roomId + res.otp);
          setSasCode(sas);

          if (!data.hasKeyFromHash && !(enablePassword && customPassword.trim()) && data.receiverPublicKey) {
            await engine.handlePeerPublicKey(data.receiverPublicKey);
          }
          if (isTextOnly && textNoteInput.trim()) {
            setTimeout(async () => {
              try {
                const sent = await engine.sendChatMessage(textNoteInput.trim());
                setMessages((prev) => [...prev, sent]);
              } catch {}
            }, 600);
          }
        });

        socket.on('peer-disconnected', () => {
          showToast('Receiver disconnected', 'info');
          if (statusRef.current === 'transferring') {
            setErrorMessage('Receiver disconnected during active transfer.');
            setStatus('error');
          }
        });

        socket.on('room-self-destructed', () => {
          setIsSelfDestructed(true);
          showToast('Room self-destructed upon completion', 'info');
        });
      });

      requestNotificationPermission();
    } catch (err: any) {
      setErrorMessage(err.message || 'Initialization error');
      setStatus('error');
      showToast(err.message || 'Initialization error', 'error');
    }
  }, [files, enablePassword, customPassword, selfDestruct, isMuted, showToast]);

  const handleReset = () => {
    releaseWakeLock();
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    if (engineRef.current) {
      engineRef.current.destroy();
      engineRef.current = null;
    }
    setFiles([]);
    setTotalSize(0);
    setStatus('idle');
    setOtp('');
    otpRef.current = '';
    setQrUrl('');
    setProgress(null);
    setMessages([]);
    setErrorMessage('');
    setIsSelfDestructed(false);
  };

  const copyToClipboard = (text: string, type: 'code' | 'link') => {
    navigator.clipboard.writeText(text);
    if (type === 'code') {
      setCopiedCode(true);
      showToast('Room code copied to clipboard!', 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setCopiedLink(true);
      showToast('Share link copied to clipboard!', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share && qrUrl) {
      try {
        await navigator.share({
          title: 'DirectTransfer Secure Transfer',
          text: `Download files using code ${otp}`,
          url: qrUrl,
        });
      } catch {}
    }
  };

  const handleSendMessage = async (text: string): Promise<void> => {
    if (engineRef.current) {
      try {
        const sentMsg = await engineRef.current.sendChatMessage(text);
        setMessages((prev) => [...prev, sentMsg]);
      } catch (err) {
        console.error('Failed to send text:', err);
      }
    }
  };

  const folderNames = Array.from(
    new Set(
      files
        .map((f) => (f as any).relativePath)
        .filter((p) => p && p.includes('/'))
        .map((p) => p.split('/')[0])
    )
  );
  const folderCount = folderNames.length;

  const imageFiles = files.filter((f) => f.type.startsWith('image/'));

  return (
    <div className="w-full space-y-4">
      <Card variant="normal" enableSpotlight={true} className="w-full min-h-[460px] sm:min-h-[500px] lg:min-h-[520px] flex flex-col justify-between p-5 sm:p-7 xl:p-8">
        {/* Card Header Status Pill */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
            <span className="text-xs font-semibold text-text-1 uppercase tracking-wider">
              {status === 'idle' ? 'Ready to Send' : 'Active Beam'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-text-3 font-mono">
            <span>Limit: 10 GB</span>
            <span>·</span>
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="text-text-3 hover:text-text-1 p-1 transition-colors cursor-pointer"
              title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-text-muted" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
          </div>
        </div>

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="mb-4 p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Stage 1: Upload & Staging Area */}
        {status === 'idle' && (
          <div className="space-y-4">
            {/* Visible Sub-Tabs: Send Files vs Beam Text */}
            <div className="flex items-center justify-center p-1 bg-surface-raised rounded-lg border border-border-subtle max-w-[280px] mx-auto text-xs">
              <button
                type="button"
                onClick={() => setSendTab('files')}
                className={`flex-1 py-1.5 px-3 rounded-md font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  sendTab === 'files'
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-elevation-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Send Files</span>
              </button>
              <button
                type="button"
                onClick={() => setSendTab('text')}
                className={`flex-1 py-1.5 px-3 rounded-md font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  sendTab === 'text'
                    ? 'bg-emerald-500 text-slate-950 font-bold shadow-elevation-sm'
                    : 'text-text-3 hover:text-text-1'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Beam Text</span>
              </button>
            </div>

            {sendTab === 'text' ? (
              /* Dedicated Visible Beam Text Composer */
              <div className="space-y-4 animate-enter">
                <div className="p-4 rounded-xl bg-surface-raised/70 border border-border-strong space-y-3">
                  <div className="flex items-center justify-between text-xs text-text-3">
                    <span className="font-semibold text-text-1">Encrypted Text / Clipboard Note</span>
                    <span className="font-mono">{textNoteInput.length} chars</span>
                  </div>
                  <textarea
                    rows={6}
                    placeholder="Type or paste confidential notes, access keys, code snippets, secrets, or links to beam..."
                    value={textNoteInput}
                    onChange={(e) => setTextNoteInput(e.target.value)}
                    className="w-full p-3 rounded-lg bg-bg-1 border border-border-strong focus:border-emerald-500 text-xs sm:text-sm text-text-1 placeholder-text-muted outline-none font-mono resize-none transition-all"
                  />
                  <p className="text-[11px] text-text-3">
                    Streams live over end-to-end encrypted WebRTC channel. Never written to server disk.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={!textNoteInput.trim()}
                  onClick={() => handleCreateRoom(true)}
                >
                  <Lock className="w-4 h-4 mr-1.5" />
                  <span>Create Encrypted Text Beam</span>
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              </div>
            ) : (
              /* Files Mode: Interactive Dropzone */
              <>
                {/* Hidden File and Directory Inputs rendered outside the clickable dropzone container */}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  id="directtransfer-file-input"
                  onChange={(e) => {
                    appendFiles(Array.from(e.target.files || []));
                    e.target.value = '';
                  }}
                />
                <input
                  ref={(el) => {
                    (folderInputRef as any).current = el;
                    if (el) {
                      el.setAttribute('webkitdirectory', '');
                      el.setAttribute('directory', '');
                      (el as any).webkitdirectory = true;
                      (el as any).directory = true;
                    }
                  }}
                  type="file"
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  multiple
                  className="hidden"
                  id="directtransfer-folder-input"
                  onChange={handleFolderChange}
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsWindowDragging(true);
                  }}
                  onDragLeave={() => setIsWindowDragging(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setIsWindowDragging(false);
                    const extracted = await getFilesFromDataTransfer(e.dataTransfer);
                    appendFiles(extracted);
                  }}
                  onClick={handleDropzoneClick}
                  className={`group relative rounded-xl p-6 sm:p-10 lg:p-12 text-center cursor-pointer border-2 border-dashed min-h-[280px] sm:min-h-[320px] lg:min-h-[350px] flex flex-col items-center justify-center transition-all duration-state ease-out-custom ${
                    isWindowDragging
                      ? 'border-emerald-400 bg-emerald-500/10 scale-[1.01]'
                      : 'border-border-strong bg-surface-raised/40 hover:border-emerald-500/60 hover:bg-surface-raised/70 animate-breathing-glow'
                  }`}
                >
                  <div className="flex flex-col items-center space-y-3">
                    <div className={`w-12 h-12 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 transition-transform duration-hover ease-out-custom shadow-elevation-sm ${
                      isWindowDragging ? 'scale-115' : 'group-hover:scale-105'
                    }`}>
                      <UploadCloud className="w-6 h-6" />
                    </div>

                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-text-1 group-hover:text-emerald-400 transition-colors">
                        {isWindowDragging ? 'Release to add files' : 'Drop Files or Folders Here'}
                      </h3>
                      <p className="text-xs text-text-3 mt-1">
                        Videos, RAW folders, archives, datasets — up to 10 GB
                      </p>
                    </div>

                    {/* Primary Action Buttons Bar */}
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleBrowseFilesClick}
                      >
                        Browse Files
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<FolderPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                        onClick={handleAddFolderClick}
                      >
                        Add Folder
                      </Button>
                    </div>
                  </div>
                </div>

            {/* Stage 2: Selected Files Queue + Progressive Options */}
            {files.length > 0 ? (
              <div className="space-y-3 pt-1">
                {/* Slim, Dismissible Merge into PDF inline chip */}
                {imageFiles.length >= 2 && showMergeChip && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-200">
                    <div className="flex items-center gap-2 truncate">
                      <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">
                        {imageFiles.length} photos ready. Merge into a single PDF?
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPdfInitialImages(imageFiles);
                          setIsImageToPdfOpen(true);
                        }}
                        className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        Merge to PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMergeChip(false)}
                        className="p-1 text-text-muted hover:text-text-1 transition-colors"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Queue Summary Header */}
                <div className="flex items-center justify-between text-xs px-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-text-1">
                      {files.length} {files.length === 1 ? 'file' : 'files'} selected
                    </span>
                    {folderCount > 0 && (
                      <span className="text-[11px] text-emerald-400 font-mono">
                        ({folderCount === 1 ? `📁 ${folderNames[0]}` : `${folderCount} folders`})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20 text-[11px]">
                      {formatBytes(totalSize)}
                    </span>
                    <button
                      onClick={() => {
                        setFiles([]);
                        setTotalSize(0);
                      }}
                      className="text-text-3 hover:text-rose-400 transition-colors text-[11px] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Clean Scrollable File Queue */}
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                  {files.map((file, idx) => {
                    const relPath = (file as any).relativePath;
                    return (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2 rounded-md bg-surface-raised border border-border-subtle text-xs hover:border-border-strong transition-all"
                      >
                        <div className="flex items-center space-x-2.5 truncate mr-2">
                          <FileIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <div className="truncate">
                            <span className="text-text-1 font-medium truncate block">
                              {file.name}
                            </span>
                            {relPath && relPath !== file.name && (
                              <span className="text-[10px] text-text-3 font-mono block truncate">
                                📁 {relPath}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-text-3 font-mono text-[11px]">
                            {formatBytes(file.size)}
                          </span>
                          <button
                            onClick={() => removeFile(idx)}
                            className="p-1 text-text-muted hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Collapsible Transfer Options Row */}
                <div className="pt-1 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => setShowOptions(!showOptions)}
                    className="flex items-center justify-between w-full py-1 text-xs text-text-3 hover:text-text-1 transition-colors cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-text-2" />
                      <span>Security & Delivery Options</span>
                      {(enablePassword || selfDestruct) && (
                        <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono">
                          Active
                        </span>
                      )}
                    </div>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-state ${showOptions ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Animated Reveal Container */}
                  <div className={`grid transition-all duration-state ease-out-custom overflow-hidden ${
                    showOptions ? 'grid-rows-[1fr] opacity-100 mt-2.5' : 'grid-rows-[0fr] opacity-0'
                  }`}>
                    <div className="min-h-0 space-y-3 p-3 rounded-md bg-surface-raised/70 border border-border-subtle text-xs">
                      <Switch
                        checked={enablePassword}
                        onChange={setEnablePassword}
                        label="Password Protection"
                        description="AES-256 encrypted with custom passphrase"
                        icon={<Key className="w-3.5 h-3.5 text-amber-400" />}
                        color="amber"
                      />

                      {enablePassword && (
                        <div className="pt-1 animate-enter">
                          <input
                            type="password"
                            placeholder="Set custom download password..."
                            value={customPassword}
                            onChange={(e) => setCustomPassword(e.target.value)}
                            className="w-full px-3 py-2 rounded-md bg-bg-1 border border-amber-500/40 text-xs text-text-1 placeholder-text-muted outline-none focus:border-amber-400 font-mono transition-all"
                          />
                        </div>
                      )}

                      <Switch
                        checked={selfDestruct}
                        onChange={setSelfDestruct}
                        label="Self-Destruct Upon Download"
                        description="Purges ephemeral room memory immediately"
                        icon={<Flame className="w-3.5 h-3.5 text-rose-400" />}
                        color="rose"
                      />
                    </div>
                  </div>
                </div>

                {/* Primary Beam Action CTA */}
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => handleCreateRoom(false)}
                >
                  <Lock className="w-4 h-4 mr-1.5" />
                  <span>Beam {files.length} {files.length === 1 ? 'File' : 'Files'} ({formatBytes(totalSize)})</span>
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    )}

        {/* Stage 3: Active Ephemeral Transfer Room */}
        {status !== 'idle' && (
          <div className="space-y-6 animate-enter">
            {/* Live Peer Stream Notice: Sender tab must stay open */}
            <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                <strong>Keep tab open:</strong> Files stream directly from your browser in real time. Do not close or refresh this tab until download completes.
              </span>
            </div>

            <StatusBadge
              status={status}
              mode={transportMode}
              expiresAt={expiresAt}
              onExpire={() => setStatus('expired')}
            />

            {sasCode && (status === 'connected' || status === 'transferring' || status === 'completed') && (
              <div className="flex justify-center -mt-2">
                <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[11px] font-mono flex items-center gap-1.5" title="Short Authentication String to verify MITM protection">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Security SAS: {sasCode}
                </span>
              </div>
            )}

            {/* Initializing / Connecting Loader */}
            {(status === 'waiting' || status === 'connecting') && !otp && (
              <div className="space-y-4 py-8 text-center animate-enter">
                <div className="w-9 h-9 mx-auto border-[3px] border-emerald-500 border-t-transparent rounded-full animate-spin" />
                <div>
                  <div className="text-sm font-semibold text-text-1">Initializing Secure Ephemeral Beam...</div>
                  <p className="text-xs text-text-3 mt-1">Connecting to signaling network and generating 6-digit transfer code</p>
                </div>
              </div>
            )}

            {/* Waiting for Receiver Screen */}
            {(status === 'waiting' || status === 'connecting') && otp && (
              <div className="space-y-5 text-center">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-text-3">
                    Share Transfer Code
                  </div>
                  <p className="text-xs text-text-2 mt-0.5">
                    Receiver enters this 6-digit code or scans QR to stream
                  </p>
                </div>

                {/* Hero 6-Digit Monospace OTP Card with 1-Click Copy */}
                <div className="inline-flex items-center justify-center gap-3 p-2 px-5 rounded-xl bg-surface-raised border border-emerald-500/30 shadow-[0_0_25px_rgba(16,185,129,0.15)]">
                  <div className="font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.25em] text-emerald-400 select-all">
                    {otp.slice(0, 3)} {otp.slice(3)}
                  </div>
                  <button
                    onClick={() => copyToClipboard(otp, 'code')}
                    className="p-2.5 rounded-md bg-surface hover:bg-slate-100 dark:hover:bg-slate-800 text-text-2 hover:text-text-1 border border-border-subtle transition-all cursor-pointer"
                    title="Copy Code"
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* 1-Click Social Share & Links Bar */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Copy className="w-3.5 h-3.5" />}
                    onClick={() => copyToClipboard(qrUrl, 'link')}
                  >
                    {copiedLink ? 'Copied Link' : 'Copy Link'}
                  </Button>

                  {typeof navigator !== 'undefined' && 'share' in navigator && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Share2 className="w-3.5 h-3.5" />}
                      onClick={handleNativeShare}
                    >
                      Share...
                    </Button>
                  )}

                  <a
                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`DirectTransfer Secure Transfer: Code *${otp}*\nOpen link: ${qrUrl}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors min-h-[36px]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodeURIComponent(qrUrl)}&text=${encodeURIComponent(`DirectTransfer Secure Transfer Code: ${otp}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors min-h-[36px]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegram</span>
                  </a>
                </div>

                {/* Collapsible QR Code Toggle */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowQrCode(!showQrCode)}
                    className="text-xs text-text-3 hover:text-text-1 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{showQrCode ? 'Hide QR Code' : 'Show QR Code'}</span>
                    {showQrCode ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>

                  {showQrCode && qrUrl && (
                    <div className="mt-3 p-4 bg-white rounded-xl shadow-elevation-lg inline-block animate-enter">
                      <QRCodeSVG
                        value={qrUrl}
                        size={160}
                        level="M"
                        includeMargin={false}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* In-Progress Transfer HUD: Smooth scaleX Progress & StatStrip */}
            {(status === 'transferring' || status === 'connected') && progress && (
              <div className="space-y-4 pt-1 animate-enter">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-1 font-medium truncate max-w-[220px]">
                    {progress.activeFileName}
                  </span>
                  <span className="font-mono text-emerald-400 font-bold text-base tabular-nums">
                    {progress.percent}%
                  </span>
                </div>

                {/* Progress Bar with smooth transform scaleX and leading edge shimmer */}
                <div className="relative w-full h-2.5 bg-bg-1 rounded-full overflow-hidden border border-border-strong">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-green-400 rounded-full transition-transform duration-state ease-out-custom shadow-[0_0_12px_rgba(16,185,129,0.5)] origin-left"
                    style={{ transform: `scaleX(${progress.percent / 100})` }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-progress-shimmer pointer-events-none" />
                </div>

                {/* Telemetry StatStrip */}
                <StatStrip
                  stats={[
                    {
                      label: 'Speed',
                      value: formatSpeed(progress.speedBytesPerSec),
                    },
                    {
                      label: 'Transferred',
                      value: formatBytes(progress.transferredBytes),
                      subvalue: `of ${formatBytes(totalSize)}`,
                    },
                    {
                      label: 'Estimated Time',
                      value: formatEta(progress.etaSeconds),
                    },
                  ]}
                />
              </div>
            )}

            {/* Cancel Transfer Action */}
            {status !== 'completed' && status !== 'error' && status !== 'expired' && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.cancelTransfer('Transfer cancelled by sender');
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
              <div className="text-center space-y-4 py-2 animate-enter">
                <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mx-auto shadow-[0_0_20px_rgba(16,185,129,0.25)]">
                  <Check className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-text-1">
                    {isSelfDestructed ? 'Session Self-Destructed' : 'Transfer Complete!'}
                  </h3>
                  <p className="text-xs text-text-3 mt-1">
                    {isSelfDestructed
                      ? 'Recipient finished download. Ephemeral keys and room memory purged.'
                      : 'Files delivered securely. Ephemeral session completed.'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleReset}
                >
                  Send Another Beam
                </Button>
              </div>
            )}

            {/* Expired / Error Screen */}
            {(status === 'expired' || status === 'error') && (
              <div className="text-center space-y-4 py-2 animate-enter">
                <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mx-auto shadow-[0_0_20px_rgba(244,63,94,0.25)]">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-text-1">
                    {status === 'expired' ? 'Beam Expired' : 'Transfer Stopped'}
                  </h3>
                  <p className="text-xs text-text-3 mt-1">
                    {errorMessage || 'The session has concluded and room state was erased.'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleReset}
                >
                  Start Fresh Beam
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Ephemeral Text & Notes Chat Accordion */}
      {status !== 'idle' && (
        <ChatPanel
          messages={messages}
          currentRole="sender"
          onSendMessage={handleSendMessage}
          disabled={status !== 'transferring' && status !== 'connected' && status !== 'waiting'}
        />
      )}

      {/* Image to PDF Conversion Studio Modal */}
      <ImageToPdfModal
        isOpen={isImageToPdfOpen}
        onClose={() => {
          setIsImageToPdfOpen(false);
          setPdfInitialImages([]);
        }}
        initialImages={pdfInitialImages}
        onBeamPdf={(pdfFile) => {
          appendFiles([pdfFile]);
        }}
      />
    </div>
  );
};
