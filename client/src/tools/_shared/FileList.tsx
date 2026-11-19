import React from 'react';
import {
  File as FileIcon,
  X,
  RotateCw,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { formatBytes } from './limits.js';

export interface FileItem {
  file: File;
  id: string;
  previewUrl?: string;
  rotation?: number; // 0, 90, 180, 270
}

export interface FileListProps {
  items: FileItem[];
  onRemove: (id: string) => void;
  onRotate?: (id: string) => void;
  onReorder?: (newItems: FileItem[]) => void;
  allowReorder?: boolean;
  disabled?: boolean;
}

export const FileList: React.FC<FileListProps> = ({
  items,
  onRemove,
  onRotate,
  onReorder,
  allowReorder = false,
  disabled = false,
}) => {
  if (items.length === 0) return null;

  const moveItem = (index: number, direction: 'up' | 'down') => {
    if (!onReorder || disabled) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= items.length) return;

    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    onReorder(copy);
  };

  return (
    <div className="w-full space-y-2" aria-label="Selected files list">
      <div className="flex items-center justify-between text-xs text-text-3 px-1">
        <span>
          {items.length} {items.length === 1 ? 'file' : 'files'} selected
        </span>
        {allowReorder && items.length > 1 && (
          <span className="italic">Use arrows or drag to rearrange page order</span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
        {items.map((item, index) => {
          const rotation = item.rotation || 0;
          return (
            <div
              key={item.id}
              className="flex items-center justify-between p-3 rounded-xl bg-surface-raised/80 border border-border-subtle hover:border-border-strong transition-all duration-150 group"
            >
              {/* Left thumbnail & info */}
              <div className="flex items-center gap-3 min-w-0">
                {allowReorder && items.length > 1 && (
                  <div className="flex flex-col gap-0.5 text-text-3">
                    <button
                      type="button"
                      disabled={index === 0 || disabled}
                      onClick={() => moveItem(index, 'up')}
                      className="p-0.5 hover:text-emerald-400 disabled:opacity-30 disabled:hover:text-text-3 transition-colors"
                      title="Move page up"
                      aria-label={`Move ${item.file.name} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1 || disabled}
                      onClick={() => moveItem(index, 'down')}
                      className="p-0.5 hover:text-emerald-400 disabled:opacity-30 disabled:hover:text-text-3 transition-colors"
                      title="Move page down"
                      aria-label={`Move ${item.file.name} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Preview / Icon */}
                <div className="w-10 h-10 rounded-lg bg-bg-1 border border-border-subtle flex items-center justify-center overflow-hidden shrink-0">
                  {item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover transition-transform duration-200"
                      style={{ transform: `rotate(${rotation}deg)` }}
                    />
                  ) : (
                    <FileIcon className="w-5 h-5 text-emerald-400" />
                  )}
                </div>

                {/* Name & size */}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-text-1 truncate max-w-xs md:max-w-md">
                    {item.file.name}
                  </p>
                  <p className="text-[10px] text-text-3 font-mono">
                    {formatBytes(item.file.size)}
                    {rotation > 0 && ` • Rotated ${rotation}°`}
                  </p>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-1 shrink-0">
                {onRotate && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRotate(item.id)}
                    className="p-1.5 text-text-3 hover:text-text-1 hover:bg-surface rounded-lg border border-transparent hover:border-border-subtle transition-colors"
                    title="Rotate 90° clockwise"
                    aria-label={`Rotate ${item.file.name} 90 degrees`}
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(item.id)}
                  className="p-1.5 text-text-3 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg border border-transparent hover:border-rose-500/20 transition-colors"
                  title="Remove file"
                  aria-label={`Remove ${item.file.name}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
