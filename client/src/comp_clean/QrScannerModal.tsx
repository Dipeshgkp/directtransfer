import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, X, AlertCircle, RefreshCw } from 'lucide-react';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (code: string, key?: string) => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    startCamera();

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    try {
      setErrorMessage('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true'); // Required for iOS Safari
        await videoRef.current.play();
        setHasPermission(true);
        startScanning();
      }
    } catch (err: any) {
      console.error('Camera access failed:', err);
      setHasPermission(false);
      setErrorMessage(
        err.name === 'NotAllowedError'
          ? 'Camera access was denied. Please allow camera permissions in your browser settings.'
          : 'Unable to access camera on this device. You can enter the 6-character code manually.'
      );
    }
  };

  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startScanning = () => {
    const scanFrame = () => {
      if (!videoRef.current || !canvasRef.current || videoRef.current.readyState !== videoRef.current.HAVE_ENOUGH_DATA) {
        animationFrameRef.current = requestAnimationFrame(scanFrame);
        return;
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });

      if (code && code.data) {
        handleQrPayload(code.data);
        return;
      }

      animationFrameRef.current = requestAnimationFrame(scanFrame);
    };

    animationFrameRef.current = requestAnimationFrame(scanFrame);
  };

  const handleQrPayload = (payload: string) => {
    try {
      stopCamera();

      // Check if QR data is an external URL
      if (payload.startsWith('http://') || payload.startsWith('https://')) {
        try {
          const url = new URL(payload);
          // S5 Item 5: Strict domain validation against QR phishing
          if (url.origin !== window.location.origin && url.hostname !== 'directtransfer.in' && url.hostname !== 'localhost') {
            setErrorMessage(`Security Alert: Untrusted external QR URL rejected (${url.hostname}). Only DirectTransfer transfer codes are permitted.`);
            return;
          }
        } catch {
          setErrorMessage('Invalid QR code format.');
          return;
        }
      }

      // Check if QR data is a URL with code parameter
      let detectedCode = '';
      let detectedKey = '';

      if (payload.includes('code=')) {
        try {
          const url = new URL(payload);
          detectedCode = url.searchParams.get('code') || '';
          if (url.hash && url.hash.includes('key=')) {
            const match = url.hash.match(/key=([^&]+)/);
            if (match && match[1]) detectedKey = match[1];
          }
        } catch {
          // If URL parsing fails, extract via regex
          const codeMatch = payload.match(/code=([a-zA-Z0-9]{6})/);
          if (codeMatch) detectedCode = codeMatch[1];
          const keyMatch = payload.match(/key=([^&#]+)/);
          if (keyMatch) detectedKey = keyMatch[1];
        }
      } else {
        // Plain 6-character code
        detectedCode = payload.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
      }

      if (detectedCode && detectedCode.length === 6) {
        onScanSuccess(detectedCode, detectedKey || undefined);
        onClose();
      } else {
        // Restart scanning if QR content was not a valid code
        startScanning();
      }
    } catch (err) {
      console.error('QR parsing error:', err);
      startScanning();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md glass-panel-raised border border-border-strong rounded-3xl overflow-hidden shadow-elevation-lg flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border-subtle bg-surface-overlay/40">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-text-1">Scan Pair QR Code</h3>
              <p className="text-[11px] text-text-3">Point your camera at the mobile screen</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-surface-raised hover:bg-slate-100 dark:hover:bg-surface-overlay text-text-3 hover:text-text-1 border border-border-subtle transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewfinder Area */}
        <div className="relative aspect-square w-full bg-black flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            playsInline
            muted
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* HUD Overlay with animated scan line */}
          {hasPermission && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="relative w-64 h-64 border-2 border-cyan-500/40 rounded-2xl">
                {/* 4 Corner Markers */}
                <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-cyan-400 rounded-tl-lg" />
                <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-cyan-400 rounded-tr-lg" />
                <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-cyan-400 rounded-bl-lg" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-cyan-400 rounded-br-lg" />

                {/* Animated Scan Line */}
                <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-bounce" />
              </div>
            </div>
          )}

          {/* Permission Error State */}
          {hasPermission === false && (
            <div className="p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs text-red-300 max-w-xs">{errorMessage}</p>
              <button
                onClick={startCamera}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-raised hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-text-1 border border-border-strong cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try Again
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-950/80 border-t border-slate-800 text-center">
          <p className="text-[11px] text-slate-400">
            Instant connection • Zero login • End-to-end encrypted
          </p>
        </div>
      </div>
    </div>
  );
};
