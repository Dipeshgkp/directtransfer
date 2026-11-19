import React, { useState } from 'react';
import { Sparkles, AlertCircle, Plus } from 'lucide-react';
import { getToolById } from '../registry.js';
import { ToolLayout } from '../_shared/ToolLayout.js';
import { ToolDropZone } from '../_shared/ToolDropZone.js';
import { FileList, FileItem } from '../_shared/FileList.js';
import { ProgressBar } from '../_shared/ProgressBar.js';
import { ResultCard } from '../_shared/ResultCard.js';
import { useToolWorker } from '../_shared/useToolWorker.js';
import { ImageToPdfOptions, ImageToPdfOptionsPanel } from './options.js';

export const ImageToPdfTool: React.FC<{ onNavigate?: (slug: string) => void }> = ({ onNavigate }) => {
  const tool = getToolById('image-to-pdf')!;
  const [items, setItems] = useState<FileItem[]>([]);
  const [options, setOptions] = useState<ImageToPdfOptions>({
    pageSize: 'a4',
    orientation: 'auto',
    margin: 'small',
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

  const handleFilesSelected = (newFiles: File[]) => {
    const newItems: FileItem[] = newFiles.map((f, i) => ({
      file: f,
      id: `${f.name}_${Date.now()}_${i}`,
      previewUrl: URL.createObjectURL(f),
      rotation: 0,
    }));
    setItems((prev) => [...prev, ...newItems]);
    reset();
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleRotate = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, rotation: ((item.rotation || 0) + 90) % 360 }
          : item
      )
    );
  };

  const handleConvert = () => {
    if (items.length === 0) return;
    const files = items.map((it) => it.file);
    const extraMeta = items.map((it) => ({ rotation: it.rotation || 0 }));
    processFiles(files, options, extraMeta);
  };

  const handleReset = () => {
    items.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setItems([]);
    reset();
  };

  return (
    <ToolLayout tool={tool} onNavigate={onNavigate}>
      <div className="space-y-6">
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
            {items.length === 0 ? (
              <ToolDropZone
                accept=".jpg,.jpeg,.png,.webp,.heic,.heif,image/*"
                multiple={true}
                onFilesSelected={handleFilesSelected}
                title="Select or drag photos here to convert"
                subtitle="Convert JPG, PNG, and WebP images. JPEG bytes are embedded 100% losslessly without re-encoding."
              />
            ) : (
              <div className="p-6 rounded-2xl bg-surface border border-border-subtle shadow-elevation-1 space-y-6">
                {/* File Management */}
                <FileList
                  items={items}
                  onRemove={handleRemove}
                  onRotate={handleRotate}
                  onReorder={setItems}
                  allowReorder={true}
                  disabled={isProcessing}
                />

                {/* Additional file add */}
                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface hover:bg-surface-raised border border-border-subtle text-xs font-medium text-text-2 hover:text-text-1 cursor-pointer transition-colors">
                    <Plus className="w-3.5 h-3.5" />
                    Add More Images
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/*"
                      multiple
                      disabled={isProcessing}
                      onChange={(e) => e.target.files && handleFilesSelected(Array.from(e.target.files))}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleReset}
                    className="text-xs text-text-3 hover:text-rose-400 transition-colors"
                  >
                    Clear All
                  </button>
                </div>

                {/* Options Panel */}
                <ImageToPdfOptionsPanel
                  options={options}
                  onChange={setOptions}
                  disabled={isProcessing}
                />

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
                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleConvert}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 font-bold text-sm transition-all shadow-glow-emerald cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      Convert to PDF
                    </button>
                  </div>
                )}
              </div>
            )}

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

export default ImageToPdfTool;
