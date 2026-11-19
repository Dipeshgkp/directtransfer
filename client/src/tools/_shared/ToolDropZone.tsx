import React, { useRef, useState, useCallback } from 'react';
import { UploadCloud, AlertCircle } from 'lucide-react';
import { isFileSizeValid, MAX_FILE_SIZE_LABEL, formatBytes } from './limits.js';

export interface ToolDropZoneProps {
  accept: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  disabled?: boolean;
}

export const ToolDropZone: React.FC<ToolDropZoneProps> = ({
  accept,
  multiple = false,
  onFilesSelected,
  title = 'Drag & drop files here, or browse',
  subtitle = `Maximum file size: ${MAX_FILE_SIZE_LABEL} per file. 100% processed on device.`,
  disabled = false,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (rawFiles: FileList | File[]) => {
      if (disabled) return;
      setSizeError(null);
      const fileArray = Array.from(rawFiles);
      if (fileArray.length === 0) return;

      const oversized = fileArray.filter((f) => !isFileSizeValid(f.size));
      if (oversized.length > 0) {
        setSizeError(
          `File "${oversized[0].name}" (${formatBytes(oversized[0].size)}) exceeds the ${MAX_FILE_SIZE_LABEL} local processing limit.`
        );
        return;
      }

      onFilesSelected(multiple ? fileArray : [fileArray[0]]);
    },
    [disabled, multiple, onFilesSelected]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (!disabled && e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="w-full">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="File upload drop zone. Drag and drop files or press enter to browse."
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !disabled && fileInputRef.current?.click()}
        className={`group relative flex flex-col items-center justify-center p-8 md:p-12 rounded-2xl border-2 border-dashed transition-all duration-200 cursor-pointer outline-none ${
          isDragging
            ? 'border-emerald-400 bg-emerald-500/10 scale-[1.01]'
            : 'border-border-subtle hover:border-emerald-500/50 bg-surface/50 hover:bg-surface-raised/80'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'focus:ring-2 focus:ring-emerald-400/50'}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
          className="hidden"
          aria-hidden="true"
        />

        <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-4 group-hover:scale-110 group-hover:bg-emerald-500/20 transition-all duration-200 shadow-glow-emerald/30">
          <UploadCloud className="w-8 h-8" aria-hidden="true" />
        </div>

        <p className="text-base md:text-lg font-semibold text-text-1 text-center mb-1.5 group-hover:text-emerald-300 transition-colors">
          {title}
        </p>

        <p className="text-xs md:text-sm text-text-3 text-center max-w-md">
          {subtitle}
        </p>

        <span className="mt-4 px-4 py-2 text-xs font-medium text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-xl border border-emerald-500/20 transition-colors">
          Select {multiple ? 'Files' : 'File'}
        </span>
      </div>

      {sizeError && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{sizeError}</span>
        </div>
      )}
    </div>
  );
};
