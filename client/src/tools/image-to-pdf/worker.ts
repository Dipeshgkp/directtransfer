import { PDFDocument, degrees } from 'pdf-lib';
import {
  ToolWorkerRequest,
  ToolWorkerResponse,
  ToolResultFile,
} from '../_shared/workerContract.js';
import { ImageToPdfOptions } from './options.js';

const PAGE_DIMS = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612.0, height: 792.0 },
};

const MARGIN_MAP = {
  none: 0,
  small: 20, // 20 points ≈ 7mm
  big: 40,   // 40 points ≈ 14mm
};

self.onmessage = async (e: MessageEvent<ToolWorkerRequest<ImageToPdfOptions>>) => {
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
      error: 'No images provided for PDF conversion.',
      code: 'UNSUPPORTED',
    } as ToolWorkerResponse);
    return;
  }

  try {
    const pdfDoc = await PDFDocument.create();
    let totalOriginalBytes = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      totalOriginalBytes += file.size;

      self.postMessage({
        type: 'progress',
        id,
        current: i + 1,
        total: files.length,
        percentage: Math.round(((i + 1) / files.length) * 100),
        stage: `Embedding page ${i + 1} of ${files.length} (${file.name})...`,
      } as ToolWorkerResponse);

      // Check for HEIC
      const isHeic =
        file.type.includes('heic') ||
        file.type.includes('heif') ||
        file.name.toLowerCase().endsWith('.heic') ||
        file.name.toLowerCase().endsWith('.heif');

      if (isHeic) {
        self.postMessage({
          type: 'error',
          id,
          error: `HEIC file "${file.name}" is not supported natively in this browser. Please convert to JPG or PNG first.`,
          code: 'UNSUPPORTED',
        } as ToolWorkerResponse);
        return;
      }

      const isJpg =
        file.type.includes('jpeg') ||
        file.type.includes('jpg') ||
        file.name.toLowerCase().endsWith('.jpg') ||
        file.name.toLowerCase().endsWith('.jpeg');

      const isPng =
        file.type.includes('png') ||
        file.name.toLowerCase().endsWith('.png');

      let embeddedImage: any;

      if (isJpg) {
        // QUALITY RULE: JPEG bytes are embedded as-is (no re-encode, zero canvas redraw)
        embeddedImage = await pdfDoc.embedJpg(file.buffer);
      } else if (isPng) {
        // PNG is embedded losslessly
        embeddedImage = await pdfDoc.embedPng(file.buffer);
      } else {
        // For other formats (e.g. WebP), convert losslessly to PNG via ImageBitmap
        try {
          const blob = new Blob([file.buffer], { type: file.type });
          const imageBitmap = await createImageBitmap(blob);
          const offscreen = new OffscreenCanvas(imageBitmap.width, imageBitmap.height);
          const ctx = offscreen.getContext('2d');
          if (ctx) {
            ctx.drawImage(imageBitmap, 0, 0);
            const pngBlob = await offscreen.convertToBlob({ type: 'image/png' });
            const pngBuf = await pngBlob.arrayBuffer();
            embeddedImage = await pdfDoc.embedPng(pngBuf);
          } else {
            throw new Error('Canvas 2D unavailable');
          }
          imageBitmap.close();
        } catch {
          self.postMessage({
            type: 'error',
            id,
            error: `Image format for "${file.name}" could not be embedded.`,
            code: 'UNSUPPORTED',
          } as ToolWorkerResponse);
          return;
        }
      }

      const imgWidth = embeddedImage.width;
      const imgHeight = embeddedImage.height;
      const rotation = file.rotation || 0;

      // Page dimensions
      let pageWidth = 595.28;
      let pageHeight = 841.89;
      const margin = MARGIN_MAP[options.margin] || 0;

      if (options.pageSize === 'fit') {
        pageWidth = imgWidth;
        pageHeight = imgHeight;
      } else {
        const standard = PAGE_DIMS[options.pageSize] || PAGE_DIMS.a4;
        const isLandscape = imgWidth > imgHeight;

        if (
          options.orientation === 'landscape' ||
          (options.orientation === 'auto' && isLandscape)
        ) {
          pageWidth = standard.height;
          pageHeight = standard.width;
        } else {
          pageWidth = standard.width;
          pageHeight = standard.height;
        }
      }

      const page = pdfDoc.addPage([pageWidth, pageHeight]);

      if (rotation !== 0) {
        page.setRotation(degrees(rotation));
      }

      // Drawing bounds
      const drawAreaW = Math.max(10, pageWidth - margin * 2);
      const drawAreaH = Math.max(10, pageHeight - margin * 2);

      const aspect = imgWidth / imgHeight;
      let drawW = drawAreaW;
      let drawH = drawAreaW / aspect;

      if (drawH > drawAreaH) {
        drawH = drawAreaH;
        drawW = drawAreaH * aspect;
      }

      const posX = margin + (drawAreaW - drawW) / 2;
      const posY = margin + (drawAreaH - drawH) / 2;

      page.drawImage(embeddedImage, {
        x: posX,
        y: posY,
        width: drawW,
        height: drawH,
      });
    }

    self.postMessage({
      type: 'progress',
      id,
      current: files.length,
      total: files.length,
      percentage: 95,
      stage: 'Assembling final PDF document...',
    } as ToolWorkerResponse);

    const pdfBytes = await pdfDoc.save();
    const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });

    const results: ToolResultFile[] = [
      {
        name: files.length === 1 ? `${files[0].name.replace(/\.[^.]+$/, '')}.pdf` : 'converted_images.pdf',
        type: 'application/pdf',
        size: pdfBytes.byteLength,
        blob: pdfBlob,
      },
    ];

    self.postMessage({
      type: 'done',
      id,
      results,
      originalSize: totalOriginalBytes,
      newSize: pdfBytes.byteLength,
    } as ToolWorkerResponse);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'An error occurred during image to PDF conversion.';
    self.postMessage({
      type: 'error',
      id,
      error: msg,
      code: 'UNKNOWN',
    } as ToolWorkerResponse);
  }
};
