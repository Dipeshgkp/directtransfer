import React from 'react';
import { Shield, Sparkles, AlertTriangle, Layers } from 'lucide-react';

export type CompressMode = 'lossless' | 'balanced' | 'maximum';

export interface CompressOptions {
  mode: CompressMode;
  targetDpi?: number;
  quality?: number;
}

export interface CompressOptionsProps {
  options: CompressOptions;
  onChange: (options: CompressOptions) => void;
  disabled?: boolean;
}

export const CompressOptionsPanel: React.FC<CompressOptionsProps> = ({
  options,
  onChange,
  disabled = false,
}) => {
  const modes = [
    {
      id: 'lossless' as CompressMode,
      title: 'Lossless (safe)',
      badge: 'Zero Quality Loss',
      badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      description: 'Cleans unused objects, optimizes font and stream tables, removes duplicate metadata. Image bytes remain 100% untouched bit-for-bit.',
      warning: 'Expect modest size reduction (5%–25%) depending on existing optimization.',
      icon: Shield,
    },
    {
      id: 'balanced' as CompressMode,
      title: 'Balanced',
      badge: 'Recommended',
      badgeColor: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
      description: 'Re-encodes and downsamples embedded high-resolution photos to 150 DPI while keeping text, fonts, and vector paths crisp and searchable.',
      warning: 'Warning: Image resolution will be reduced for high-DPI photos.',
      icon: Sparkles,
    },
    {
      id: 'maximum' as CompressMode,
      title: 'Maximum',
      badge: 'Smallest File',
      badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      description: 'Rasterizes complete document pages to high-efficiency JPEGs. Maximum possible compression for scanned papers and receipts.',
      warning: 'Warning: Text will no longer be selectable or searchable.',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="p-6 rounded-2xl bg-surface border border-border-subtle">
      <h3 className="text-sm font-semibold text-text-1 mb-3 flex items-center gap-2">
        <Layers className="w-4 h-4 text-emerald-400" />
        Select Compression Level
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {modes.map((mode) => {
          const isSelected = options.mode === mode.id;
          const Icon = mode.icon;
          return (
            <button
              key={mode.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...options, mode: mode.id })}
              className={`p-4 rounded-xl border text-left transition-all duration-150 flex flex-col justify-between ${
                isSelected
                  ? 'border-emerald-500/50 bg-emerald-500/10 shadow-sm'
                  : 'border-border-subtle hover:border-border-strong bg-surface-raised/50 hover:bg-surface-raised'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${isSelected ? 'text-emerald-400' : 'text-text-3'}`} />
                    <span className="text-sm font-bold text-text-1">{mode.title}</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${mode.badgeColor}`}>
                    {mode.badge}
                  </span>
                </div>
                <p className="text-xs text-text-3 leading-relaxed mb-3">
                  {mode.description}
                </p>
              </div>

              <div className="text-[11px] font-medium text-amber-400/90 bg-amber-500/10 p-2 rounded-lg border border-amber-500/15">
                {mode.warning}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
