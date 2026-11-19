import React, { useState, useEffect } from 'react';
import { X, Download, FileText, Image, Video, Music, FileQuestion, AlertTriangle } from 'lucide-react';
import { ReceivedFile } from '../types.js';
import { formatBytes, triggerFileDownload, checkFileSafety } from '../lib/fileUtils.js';

interface FilePreviewModalProps {
  file: ReceivedFile | null;
  onClose: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({ file, onClose }) => {
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setTextContent(null);
      return;
    }

    // Only read safe plaintext formats (no html/svg/executable)
    const isSafeText =
      (file.type?.startsWith('text/') && !file.type.includes('html') && !file.type.includes('xml')) ||
      file.name.endsWith('.txt') ||
      file.name.endsWith('.json') ||
      file.name.endsWith('.md') ||
      file.name.endsWith('.csv') ||
      file.name.endsWith('.log');

    if (isSafeText && file.blob) {
      const reader = new FileReader();
      reader.onload = () => {
        setTextContent(reader.result as string);
      };
      reader.readAsText(file.blob);
    } else {
      setTextContent(null);
    }
  }, [file]);

  if (!file) return null;

  const safety = checkFileSafety(file.name);
  const isRasterImage =
    (/\.(png|jpe?g|gif|webp)$/i.test(file.name) || (file.type?.startsWith('image/') && !file.name.endsWith('.svg') && file.type !== 'image/svg+xml')) &&
    !safety.isDangerous;
  const isPdf = (file.type === 'application/pdf' || file.name.endsWith('.pdf')) && !safety.isDangerous;
  const isVideo = file.type?.startsWith('video/') || /\.(mp4|webm|ogg)$/i.test(file.name);
  const isAudio = file.type?.startsWith('audio/') || /\.(mp3|wav|ogg)$/i.test(file.name);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 px-6 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center space-x-3 truncate">
            {safety.isDangerous ? (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            ) : isRasterImage ? (
              <Image className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : isPdf ? (
              <FileText className="w-5 h-5 text-red-400 shrink-0" />
            ) : isVideo ? (
              <Video className="w-5 h-5 text-blue-400 shrink-0" />
            ) : isAudio ? (
              <Music className="w-5 h-5 text-purple-400 shrink-0" />
            ) : (
              <FileQuestion className="w-5 h-5 text-cyan-400 shrink-0" />
            )}
            <div className="truncate">
              <h3 className="text-sm font-bold text-text-1 truncate">{file.name}</h3>
              <p className="text-[11px] text-text-3 font-mono">{formatBytes(file.size)}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => triggerFileDownload(file.blob, file.name)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold shadow-[0_0_15px_rgba(34,197,94,0.3)] transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl bg-surface-raised hover:bg-slate-100 dark:hover:bg-surface-overlay text-text-3 hover:text-text-1 border border-border-subtle transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Safety Banner if executable or double extension */}
        {safety.isDangerous && (
          <div className="px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{safety.reason || 'Potentially harmful file format. Inline preview is disabled for security.'}</span>
          </div>
        )}

        {/* Preview Content Body */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-surface-raised/40 flex items-center justify-center min-h-[300px]">
          {safety.isDangerous ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h4 className="text-sm font-semibold text-text-1">Preview Blocked for Security</h4>
              <p className="text-xs text-text-3 max-w-sm mx-auto">
                Executable scripts and non-raster vectors cannot be previewed in the browser. You may download this file if you trust the sender.
              </p>
              <button
                onClick={() => triggerFileDownload(file.blob, file.name)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download Anyway
              </button>
            </div>
          ) : isRasterImage ? (
            <img
              src={file.downloadUrl}
              alt={file.name}
              className="max-h-[70vh] max-w-full object-contain rounded-xl shadow-lg"
            />
          ) : isPdf ? (
            <iframe
              src={file.downloadUrl}
              title={file.name}
              sandbox="allow-same-origin"
              className="w-full h-[70vh] rounded-xl border border-border-strong bg-white"
            />
          ) : isVideo ? (
            <video
              src={file.downloadUrl}
              controls
              autoPlay
              className="max-h-[70vh] max-w-full rounded-xl"
            />
          ) : isAudio ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 mx-auto">
                <Music className="w-8 h-8" />
              </div>
              <audio src={file.downloadUrl} controls className="w-72 sm:w-96" />
            </div>
          ) : textContent !== null ? (
            <pre className="w-full max-h-[70vh] p-4 bg-surface-raised border border-border-strong rounded-xl text-xs font-mono text-text-1 overflow-auto whitespace-pre-wrap select-all">
              {textContent}
            </pre>
          ) : (
            <div className="p-8 text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-surface-raised border border-border-strong flex items-center justify-center text-text-3 mx-auto">
                <FileQuestion className="w-8 h-8" />
              </div>
              <h4 className="text-sm font-semibold text-text-1">Preview Not Supported for this File Type</h4>
              <p className="text-xs text-text-3 max-w-xs mx-auto">
                This document is ready to download. Click below to save it to this computer.
              </p>
              <button
                onClick={() => triggerFileDownload(file.blob, file.name)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Save to Computer
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
