import React from 'react';
import { X, Loader2 } from 'lucide-react';

export interface ProgressBarProps {
  current: number;
  total: number;
  percentage: number;
  stage: string;
  onCancel: () => void;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  current,
  total,
  percentage,
  stage,
  onCancel,
}) => {
  const clamped = Math.min(100, Math.max(0, Math.round(percentage)));

  return (
    <div
      className="p-6 rounded-2xl bg-surface-raised/90 border border-border-subtle shadow-elevation-2 backdrop-blur-md transition-all duration-200"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-4 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 className="w-5 h-5 text-emerald-400 animate-spin shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium text-text-1 truncate">{stage}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono text-emerald-400 font-semibold">{clamped}%</span>
          {total > 1 && (
            <span className="text-xs text-text-3 font-mono">
              ({current}/{total})
            </span>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 active:bg-rose-500/20 rounded-lg border border-rose-500/20 transition-colors focus:outline-none focus:ring-2 focus:ring-rose-500/50"
            aria-label="Cancel processing"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Cancel
          </button>
        </div>
      </div>

      {/* Accessible Track */}
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${stage}: ${clamped}% complete`}
        className="h-2 w-full bg-bg-1/80 rounded-full overflow-hidden border border-border-subtle/50"
      >
        <div
          className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 rounded-full transition-all duration-200 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>

      <div className="sr-only">
        {stage}. Processed {current} of {total} items. {clamped} percent complete.
      </div>
    </div>
  );
};
