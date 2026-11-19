import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import {
  ToolWorkerRequest,
  ToolWorkerResponse,
  ToolResultFile,
} from '../_shared/workerContract.js';
import { MAX_PAGE_PIXELS } from '../_shared/limits.js';
import { PdfToJpgOptions } from './options.js';

// Configure self-hosted worker source
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

function parsePageRange(rangeStr: string, totalPages: number): number[] {
  if (!rangeStr || !rangeStr.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages = new Set<number>();
  const parts = rangeStr.split(',');

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (!isNaN(start) && !isNaN(end)) {
        for (let p = Math.max(1, start); p <= Math.min(totalPages, end); p++) {
          pages.add(p);
        }
      }
    } else {
      const p = parseInt(trimmed, 10);
      if (!isNaN(p) && p >= 1 && p <= totalPages) {
        pages.add(p);
      }
    }
  }

  const result = Array.from(pages).sort((a, b) => a - b);
  return result.length > 0 ? result : Array.from({ length: totalPages }, (_, i) => i + 1);
}

self.onmessage = async (e: MessageEvent<ToolWorkerRequest<PdfToJpgOptions>>) => {
  const { id, action, files, options } = e.data;

  if (action === 'cancel') {
    self.postMessage({
      type: 'error',
      id,
      error: 'Conversion was cancelled by user.',
      code: 'CANCELLED',
    } as ToolWorkerResponse);
    return;
  }

  if (!files || files.length === 0) {
    self.postMessage({
      type: 'error',
      id,
      error: 'No PDF file was provided for conversion.',
      code: 'UNSUPPORTED',
    } as ToolWorkerResponse);
    return;
  }

  const inputFile = files[0];

  try {
    self.postMessage({
      type: 'progress',
      id,
      current: 0,
      total: 100,
      percentage: 5,
      stage: 'Loading PDF document (sandboxed, isEvalSupported=false)...',
    } as ToolWorkerResponse);

    let pdfDoc: pdfjsLib.PDFDocumentProxy;
    try {
      // SECURITY RULE: isEvalSupported: false to prevent code execution on untrusted PDFs
      const loadingTask = pdfjsLib.getDocument({
        data: inputFile.buffer,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      pdfDoc = await loadingTask.promise;
    } catch (err: unknown) {
      const errStr = err instanceof Error ? err.message : String(err);
      if (errStr.includes('PasswordException') || errStr.toLowerCase().includes('password')) {
        self.postMessage({
          type: 'error',
          id,
          error: 'This PDF is password protected. Please unlock the PDF before converting.',
          code: 'PASSWORD_PROTECTED',
        } as ToolWorkerResponse);
        return;
      }
      self.postMessage({
        type: 'error',
        id,
        error: 'The PDF document is corrupt or has an unrecognized format.',
        code: 'CORRUPT',
      } as ToolWorkerResponse);
      return;
    }

    const totalPages = pdfDoc.numPages;
    const targetPages =
      options.pageRangeMode === 'custom'
        ? parsePageRange(options.customRange, totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);

    const baseScale = options.dpi / 72;
    const format = options.format === 'png' ? 'png' : 'jpeg';
    const mimeType = `image/${format}`;
    const ext = format === 'jpeg' ? 'jpg' : 'png';
    const quality = options.format === 'jpeg' ? (options.quality || 0.92) : undefined;

    const renderedBlobs: Array<{ pageNum: number; blob: Blob; size: number }> = [];
    const zip = targetPages.length > 1 ? new JSZip() : null;
    let downscaleNotice = false;

    for (let i = 0; i < targetPages.length; i++) {
      const pageNum = targetPages[i];

      self.postMessage({
        type: 'progress',
        id,
        current: i + 1,
        total: targetPages.length,
        percentage: Math.round(((i + 1) / targetPages.length) * 90),
        stage: `Rendering page ${pageNum} (${i + 1} of ${targetPages.length})...`,
      } as ToolWorkerResponse);

      const page = await pdfDoc.getPage(pageNum);
      let viewport = page.getViewport({ scale: baseScale });

      // Memory Guard: cap pixel count per page (e.g. 100 MP)
      const currentPixels = viewport.width * viewport.height;
      if (currentPixels > MAX_PAGE_PIXELS) {
        const factor = Math.sqrt(MAX_PAGE_PIXELS / currentPixels);
        viewport = page.getViewport({ scale: baseScale * factor });
        downscaleNotice = true;
      }

      const canvasWidth = Math.floor(viewport.width);
      const canvasHeight = Math.floor(viewport.height);

      const offscreen = new OffscreenCanvas(canvasWidth, canvasHeight);
      const ctx = offscreen.getContext('2d');

      if (!ctx) {
        throw new Error('OffscreenCanvas 2D context unavailable');
      }

      // Fill white background for transparent elements
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      const renderContext = {
        canvasContext: ctx as any,
        viewport,
      };

      await page.render(renderContext).promise;

      const blob = await offscreen.convertToBlob({ type: mimeType, quality });
      renderedBlobs.push({ pageNum, blob, size: blob.size });

      if (zip) {
        const fileName = `page_${String(pageNum).padStart(3, '0')}.${ext}`;
        zip.file(fileName, blob);
      }

      // Release page memory immediately
      page.cleanup();
    }

    const baseName = inputFile.name.replace(/\.pdf$/i, '');
    let finalResults: ToolResultFile[] = [];
    let totalOutputSize = 0;

    if (renderedBlobs.length === 1) {
      const single = renderedBlobs[0];
      totalOutputSize = single.size;
      finalResults = [
        {
          name: `${baseName}_page_${single.pageNum}.${ext}`,
          type: mimeType,
          size: single.size,
          blob: single.blob,
        },
      ];
    } else if (zip) {
      self.postMessage({
        type: 'progress',
        id,
        current: targetPages.length,
        total: targetPages.length,
        percentage: 95,
        stage: 'Packaging images into ZIP archive...',
      } as ToolWorkerResponse);

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      totalOutputSize = zipBlob.size;
      finalResults = [
        {
          name: `${baseName}_images.zip`,
          type: 'application/zip',
          size: zipBlob.size,
          blob: zipBlob,
        },
      ];
    }

    self.postMessage({
      type: 'done',
      id,
      results: finalResults,
      originalSize: inputFile.size,
      newSize: totalOutputSize,
      meta: {
        pageCount: renderedBlobs.length,
        downscaleNotice,
      },
    } as ToolWorkerResponse);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'An error occurred during PDF to image conversion.';
    self.postMessage({
      type: 'error',
      id,
      error: msg,
      code: 'UNKNOWN',
    } as ToolWorkerResponse);
  }
};
