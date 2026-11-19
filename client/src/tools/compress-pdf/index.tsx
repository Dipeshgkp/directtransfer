import React, { useState } from 'react';
import { FileArchive, Sparkles, AlertCircle } from 'lucide-react';
import { getToolById } from '../registry.js';
import { ToolLayout } from '../_shared/ToolLayout.js';
import { ToolDropZone } from '../_shared/ToolDropZone.js';
import { ProgressBar } from '../_shared/ProgressBar.js';
import { ResultCard } from '../_shared/ResultCard.js';
import { useToolWorker } from '../_shared/useToolWorker.js';
import { CompressOptions, CompressOptionsPanel } from './options.js';

export const CompressPdfTool: React.FC<{ onNavigate?: (slug: string) => void }> = ({ onNavigate }) => {
  const tool = getToolById('compress-pdf')!;
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [options, setOptions] = useState<CompressOptions>({
    mode: 'balanced',
  });

  const {
    isProcessing,
    progress,
    results,
    stats,
    error,
    processFiles,
    cancel,
    reset,
  } = useToolWorker({
    workerFactory: () =>
      new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
  });

  const handleFileSelected = (files: File[]) => {
    if (files.length > 0) {
      setSelectedFile(files[0]);
      reset();
    }
  };

  const handleStartCompress = () => {
    if (!selectedFile) return;
    processFiles([selectedFile], options);
  };

  const handleReset = () => {
    setSelectedFile(null);
    reset();
  };

  return (
    <ToolLayout tool={tool} onNavigate={onNavigate}>
      <div className="space-y-6">
        {/* Results Screen */}
        {results && stats ? (
          <ResultCard
            results={results}
            originalSize={stats.originalSize}
            newSize={stats.newSize}
            meta={stats.meta}
            onReset={handleReset}
            onNavigateHome={() => onNavigate?.('/')}
          />
        ) : (
          <>
            {/* Drop Zone */}
            {!selectedFile ? (
              <ToolDropZone
                accept=".pdf,application/pdf"
                multiple={false}
                onFilesSelected={handleFileSelected}
                title="Drop your PDF here to compress"
                subtitle="Select any PDF document up to 200 MB. Compression runs entirely in your browser."
              />
            ) : (
              <div className="p-6 rounded-2xl bg-surface border border-border-subtle shadow-elevation-1">
                <div className="flex items-center justify-between mb-6 pb-4 border-b border-border-subtle">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                      <FileArchive className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-1 truncate">{selectedFile.name}</p>
                      <p className="text-xs text-text-3 font-mono">
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleReset}
                    className="text-xs text-text-3 hover:text-rose-400 transition-colors px-2 py-1"
                  >
                    Change PDF
                  </button>
                </div>

                {/* Options Selection */}
                <div className="mb-6">
                  <CompressOptionsPanel
                    options={options}
                    onChange={setOptions}
                    disabled={isProcessing}
                  />
                </div>

                {/* Processing State */}
                {isProcessing && progress ? (
                  <ProgressBar
                    current={progress.current}
                    total={progress.total}
                    percentage={progress.percentage}
                    stage={progress.stage}
                    onCancel={cancel}
                  />
                ) : (
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={handleStartCompress}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-sm transition-all shadow-glow-emerald cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      Compress PDF
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className="flex items-center gap-3 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm"
              >
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </>
        )}
      </div>
    </ToolLayout>
  );
};

export default CompressPdfTool;
