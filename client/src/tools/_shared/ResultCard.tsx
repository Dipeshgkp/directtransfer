import React from 'react';
import {
  Download,
  Share2,
  RotateCcw,
  CheckCircle2,
  FileCheck,
  TrendingDown,
  Info,
} from 'lucide-react';
import { ToolResultFile } from './workerContract.js';
import { downloadBlob } from './download.js';
import { formatBytes } from './limits.js';
import { stageFilesForBeam } from './beamBridge.js';

export interface ResultCardProps {
  results: ToolResultFile[];
  originalSize: number;
  newSize: number;
  meta?: Record<string, unknown>;
  onReset: () => void;
  onNavigateHome?: () => void;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  results,
  originalSize,
  newSize,
  meta,
  onReset,
  onNavigateHome,
}) => {
  if (!results || results.length === 0) return null;

  const isMultiFile = results.length > 1;
  const isSmaller = newSize < originalSize;
  const savingsBytes = Math.max(0, originalSize - newSize);
  const savingsPercent = originalSize > 0 && isSmaller
    ? Math.round(((originalSize - newSize) / originalSize) * 100)
    : 0;

  const isAlreadyOptimised = meta?.isAlreadyOptimised === true || (!isSmaller && originalSize > 0);

  const handleDownloadAll = () => {
    results.forEach((file, index) => {
      // Add slight delay between multiple downloads if needed
      setTimeout(() => {
        downloadBlob(file.blob, file.name);
      }, index * 200);
    });
  };

  const handleSendViaDirectTransfer = () => {
    const fileObjects = results.map(
      (r) => new File([r.blob], r.name, { type: r.type || 'application/octet-stream' })
    );

    stageFilesForBeam(fileObjects, () => {
      if (onNavigateHome) {
        onNavigateHome();
      } else {
        window.location.href = '/';
      }
    });
  };

  return (
    <div className="p-6 md:p-8 rounded-2xl bg-surface-raised border border-border-strong shadow-elevation-2 backdrop-blur-md transition-all duration-300">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-text-1">Processing Complete!</h2>
          <p className="text-xs text-text-3">
            {isMultiFile
              ? `${results.length} files successfully generated on your device.`
              : 'Your file is ready to download or share.'}
          </p>
        </div>
      </div>

      {/* Stats Comparison Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 p-4 rounded-xl bg-bg-1/70 border border-border-subtle mb-6">
        <div>
          <span className="text-[11px] uppercase tracking-wider text-text-3 block mb-1">
            Original Size
          </span>
          <span className="text-base font-semibold text-text-2 font-mono">
            {formatBytes(originalSize)}
          </span>
        </div>
        <div>
          <span className="text-[11px] uppercase tracking-wider text-text-3 block mb-1">
            New Size
          </span>
          <span className="text-base font-semibold text-emerald-400 font-mono">
            {formatBytes(newSize)}
          </span>
        </div>
        <div className="col-span-2 md:col-span-1">
          <span className="text-[11px] uppercase tracking-wider text-text-3 block mb-1">
            {isAlreadyOptimised ? 'Status' : 'Savings'}
          </span>
          {isAlreadyOptimised ? (
            <span className="inline-flex items-center gap-1 text-xs text-amber-400 font-medium">
              <Info className="w-3.5 h-3.5" /> Already well optimised
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-base font-semibold text-emerald-400 font-mono">
              <TrendingDown className="w-4 h-4" />
              {savingsPercent}% (-{formatBytes(savingsBytes)})
            </span>
          )}
        </div>
      </div>

      {/* Result File(s) List */}
      <div className="space-y-2 mb-6 max-h-48 overflow-y-auto pr-1">
        {results.map((file, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between p-3 rounded-xl bg-bg-0/60 border border-border-subtle hover:border-border-strong transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-1 truncate">{file.name}</p>
                <p className="text-[10px] text-text-3 font-mono">{formatBytes(file.size)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => downloadBlob(file.blob, file.name)}
              className="px-2.5 py-1 text-xs font-medium text-text-2 hover:text-text-1 bg-surface hover:bg-surface-raised rounded-lg border border-border-subtle transition-colors shrink-0"
              title={`Download ${file.name}`}
            >
              Download
            </button>
          </div>
        ))}
      </div>

      {/* Primary Actions */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={handleDownloadAll}
          className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-sm transition-all shadow-glow-emerald cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{isMultiFile ? `Download All (${results.length})` : 'Download File'}</span>
        </button>

        <button
          type="button"
          onClick={handleSendViaDirectTransfer}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 active:bg-cyan-500/30 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 font-semibold text-sm transition-all cursor-pointer"
          title="Direct in-memory peer-to-peer file transfer without re-uploading"
        >
          <Share2 className="w-4 h-4 shrink-0" />
          <span>Send via DirectTransfer</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-surface hover:bg-surface-raised active:bg-bg-1 text-text-2 hover:text-text-1 border border-border-strong font-medium text-sm transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>Start Over</span>
        </button>
      </div>
    </div>
  );
};
