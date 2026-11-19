import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Trash2,
  Download,
  Send,
  Loader2,
} from 'lucide-react';
import { buildPdfFromImages } from '../lib/pdfBuilder.js';
import { Modal } from './ui/Modal.js';
import { Button } from './ui/Button.js';
import { useToast } from './ui/Toast.js';

export interface ImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  dataUrl: string;
  width: number;
  height: number;
  rotation: number; // 0, 90, 180, 270
}

interface ImageToPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialImages?: File[];
  onBeamPdf?: (pdfFile: File) => void;
}

export const ImageToPdfModal: React.FC<ImageToPdfModalProps> = ({
  isOpen,
  onClose,
  initialImages = [],
  onBeamPdf,
}) => {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [pageSize, setPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [orientation, setOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [margin, setMargin] = useState<number>(0); // 0mm, 5mm, 10mm
  const [docTitle, setDocTitle] = useState<string>('DirectTransfer_Document');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generateProgress, setGenerateProgress] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  const processFiles = async (filesToProcess: File[]) => {
    const validImages = filesToProcess.filter((f) => f.type.startsWith('image/'));
    if (validImages.length === 0) return;

    const newItems: ImageItem[] = [];

    for (let i = 0; i < validImages.length; i++) {
      const file = validImages[i];
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const { width, height } = await getImageDimensions(dataUrl);

        newItems.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          name: file.name,
          size: file.size,
          dataUrl,
          width,
          height,
          rotation: 0,
        });
      } catch (err) {
        console.error('Failed to read image:', file.name, err);
      }
    }

    setImages((prev) => [...prev, ...newItems]);
    showToast(`Added ${newItems.length} photos`, 'info');
  };

  useEffect(() => {
    if (isOpen && initialImages.length > 0) {
      processFiles(initialImages);
    }
  }, [isOpen, initialImages]);

  const readFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const getImageDimensions = (dataUrl: string): Promise<{ width: number; height: number }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      img.onerror = reject;
      img.src = dataUrl;
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const moveImage = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= images.length) return;

    // Trigger subtle haptic on mobile if supported
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(10);
    }

    setImages((prev) => {
      const updated = [...prev];
      const temp = updated[index];
      updated[index] = updated[targetIndex];
      updated[targetIndex] = temp;
      return updated;
    });
  };

  const rotateImage = (index: number) => {
    setImages((prev) => {
      const updated = [...prev];
      const item = updated[index];
      const newRotation = (item.rotation + 90) % 360;
      return [
        ...updated.slice(0, index),
        { ...item, rotation: newRotation },
        ...updated.slice(index + 1),
      ];
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const generatePdfBlob = async (): Promise<Blob> => {
    if (images.length === 0) {
      throw new Error('No images selected to convert.');
    }

    setIsGenerating(true);
    setGenerateProgress('Initializing PDF builder...');

    try {
      const blob = await buildPdfFromImages(
        images.map((img) => ({
          dataUrl: img.dataUrl,
          width: img.width,
          height: img.height,
          rotation: img.rotation,
        })),
        {
          pageSize,
          orientation,
          marginMm: margin,
          onProgress: (current, total) => {
            setGenerateProgress(`Rendering page ${current} of ${total}...`);
          },
        }
      );
      return blob;
    } finally {
      setIsGenerating(false);
      setGenerateProgress('');
    }
  };

  const handleDownload = async () => {
    try {
      const blob = await generatePdfBlob();
      const filename = `${docTitle.trim() || 'DirectTransfer_Document'}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${filename}`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to generate PDF', 'error');
    }
  };

  const handleBeam = async () => {
    try {
      const blob = await generatePdfBlob();
      const filename = `${docTitle.trim() || 'DirectTransfer_Document'}.pdf`;
      const pdfFile = new File([blob], filename, { type: 'application/pdf', lastModified: Date.now() });

      if (onBeamPdf) {
        onBeamPdf(pdfFile);
        showToast('PDF loaded into transfer queue!', 'success');
        onClose();
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to beam PDF', 'error');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="4xl"
      title="Image to PDF Studio"
      subtitle="Client-side high-resolution document compiler"
      badge={
        <span className="text-[10px] font-mono uppercase bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 px-2 py-0.5 rounded-full">
          100% Client-Side
        </span>
      }
    >
      <div className="space-y-5">
        {/* Settings Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-surface border border-border-subtle text-xs">
          <div>
            <label className="text-text-3 font-medium block mb-1">Document Name</label>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="DirectTransfer_Document"
              className="w-full px-2.5 py-1.5 rounded-md bg-bg-1 border border-border-strong text-text-1 font-mono text-xs focus:border-cyan-400 outline-none"
            />
          </div>

          <div>
            <label className="text-text-3 font-medium block mb-1">Page Format</label>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as any)}
              className="w-full px-2.5 py-1.5 rounded-md bg-bg-1 border border-border-strong text-text-1 text-xs focus:border-cyan-400 outline-none cursor-pointer"
            >
              <option value="a4">A4 (Standard 210x297)</option>
              <option value="letter">US Letter</option>
              <option value="fit">Fit to Image (No White Bars)</option>
            </select>
          </div>

          <div>
            <label className="text-text-3 font-medium block mb-1">Orientation</label>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as any)}
              disabled={pageSize === 'fit'}
              className="w-full px-2.5 py-1.5 rounded-md bg-bg-1 border border-border-strong text-text-1 text-xs focus:border-cyan-400 outline-none cursor-pointer disabled:opacity-40"
            >
              <option value="auto">Auto (Smart Aspect)</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>

          <div>
            <label className="text-text-3 font-medium block mb-1">Margins</label>
            <select
              value={margin}
              onChange={(e) => setMargin(Number(e.target.value))}
              disabled={pageSize === 'fit'}
              className="w-full px-2.5 py-1.5 rounded-md bg-bg-1 border border-border-strong text-text-1 text-xs focus:border-cyan-400 outline-none cursor-pointer disabled:opacity-40"
            >
              <option value={0}>Zero Margin (Full Bleed)</option>
              <option value={5}>Compact (5 mm)</option>
              <option value={10}>Standard (10 mm)</option>
            </select>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-border-strong hover:border-cyan-400 bg-surface-raised/40 hover:bg-surface-raised/70 transition-all rounded-lg p-5 text-center cursor-pointer group"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFileChange}
          />
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-10 h-10 rounded-md bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400 group-hover:scale-105 transition-transform">
              <Upload className="w-5 h-5" />
            </div>
            <h4 className="text-xs sm:text-sm font-semibold text-text-1 group-hover:text-cyan-400 transition-colors">
              Drop images here or click to browse
            </h4>
            <p className="text-[11px] text-text-3">
              JPG, PNG, WEBP, GIF — Add multiple pages at once
            </p>
          </div>
        </div>

        {/* Thumbnail Card Grid */}
        {images.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-semibold text-text-1">
                Pages: {images.length}
              </span>
              <button
                onClick={() => setImages([])}
                className="text-text-3 hover:text-rose-400 transition-colors cursor-pointer text-[11px]"
              >
                Clear All
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[42vh] overflow-y-auto custom-scrollbar pr-1">
              {images.map((img, idx) => (
                <div
                  key={img.id}
                  className="group relative flex flex-col bg-surface border border-border-subtle rounded-md overflow-hidden hover:border-border-strong transition-all"
                >
                  {/* Page Badge */}
                  <div className="absolute top-1.5 left-1.5 z-10 px-2 py-0.5 rounded-sm bg-bg-0/90 border border-border-subtle text-[10px] font-mono font-bold text-text-1">
                    #{idx + 1}
                  </div>

                  {/* Thumbnail */}
                  <div className="h-32 w-full flex items-center justify-center bg-bg-1/80 p-2 overflow-hidden">
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      style={{
                        transform: `rotate(${img.rotation}deg)`,
                        transition: 'transform 0.2s ease',
                      }}
                      className="max-h-full max-w-full object-contain rounded"
                    />
                  </div>

                  {/* Controls */}
                  <div className="p-2 bg-surface-raised border-t border-border-subtle flex flex-col space-y-1.5">
                    <div className="truncate text-[11px] font-medium text-text-1">
                      {img.name}
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-border-subtle">
                      {/* Reorder Buttons */}
                      <div className="flex items-center space-x-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveImage(idx, 'left')}
                          className="p-1 text-text-3 hover:text-text-1 disabled:opacity-20 rounded transition-colors"
                          title="Move Earlier"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => moveImage(idx, 'right')}
                          className="p-1 text-text-3 hover:text-text-1 disabled:opacity-20 rounded transition-colors"
                          title="Move Later"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Rotate & Delete */}
                      <div className="flex items-center space-x-0.5">
                        <button
                          type="button"
                          onClick={() => rotateImage(idx)}
                          className="p-1 text-text-3 hover:text-cyan-400 rounded transition-colors"
                          title="Rotate 90°"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          className="p-1 text-text-3 hover:text-rose-400 rounded transition-colors"
                          title="Remove Page"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-text-muted">
            No images added yet. Click above or drag & drop photos to start building your PDF.
          </div>
        )}

        {/* Modal Action Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border-subtle">
          <div className="text-xs text-text-3 font-mono">
            {images.length > 0
              ? `${images.length} ${images.length === 1 ? 'page' : 'pages'} configured`
              : 'Add at least 1 image'}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <Button
              variant="secondary"
              size="md"
              icon={isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" /> : <Download className="w-3.5 h-3.5 text-cyan-400" />}
              disabled={images.length === 0 || isGenerating}
              onClick={handleDownload}
            >
              {isGenerating ? (generateProgress || 'Compiling...') : 'Download PDF'}
            </Button>

            {onBeamPdf && (
              <Button
                variant="primary"
                size="md"
                icon={isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                disabled={images.length === 0 || isGenerating}
                onClick={handleBeam}
              >
                Beam as PDF
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
