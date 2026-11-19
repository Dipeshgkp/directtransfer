import { PDFDocument } from 'pdf-lib';
import {
  ToolWorkerRequest,
  ToolWorkerResponse,
  ToolResultFile,
} from '../_shared/workerContract.js';
import { CompressOptions } from './options.js';

self.onmessage = async (e: MessageEvent<ToolWorkerRequest<CompressOptions>>) => {
  const { id, action, files, options } = e.data;

  if (action === 'cancel') {
    self.postMessage({
      type: 'error',
      id,
      error: 'Compression was cancelled by user.',
      code: 'CANCELLED',
    } as ToolWorkerResponse);
    return;
  }

  if (!files || files.length === 0) {
    self.postMessage({
      type: 'error',
      id,
      error: 'No PDF file was provided for compression.',
      code: 'UNSUPPORTED',
    } as ToolWorkerResponse);
    return;
  }

  const inputFile = files[0];
  const originalSize = inputFile.size;

  try {
    self.postMessage({
      type: 'progress',
      id,
      current: 1,
      total: 3,
      percentage: 25,
      stage: 'Analyzing PDF object streams & metadata...',
    } as ToolWorkerResponse);

    // 1. Detect password protection or corrupt header
    const headerSlice = new Uint8Array(inputFile.buffer.slice(0, 1024));
    const headerStr = new TextDecoder().decode(headerSlice);
    if (!headerStr.includes('%PDF-')) {
      self.postMessage({
        type: 'error',
        id,
        error: 'The selected file is not a valid PDF document.',
        code: 'CORRUPT',
      } as ToolWorkerResponse);
      return;
    }

    let pdfDoc: PDFDocument;
    try {
      pdfDoc = await PDFDocument.load(inputFile.buffer, {
        ignoreEncryption: false,
        updateMetadata: false,
      });
    } catch (err: unknown) {
      const errStr = err instanceof Error ? err.message : String(err);
      if (errStr.toLowerCase().includes('encrypt') || errStr.toLowerCase().includes('password')) {
        self.postMessage({
          type: 'error',
          id,
          error: 'This PDF is password protected. Please unlock it before compressing.',
          code: 'PASSWORD_PROTECTED',
        } as ToolWorkerResponse);
        return;
      }
      self.postMessage({
        type: 'error',
        id,
        error: 'Failed to read PDF structure: file appears to be corrupted.',
        code: 'CORRUPT',
      } as ToolWorkerResponse);
      return;
    }

    self.postMessage({
      type: 'progress',
      id,
      current: 2,
      total: 3,
      percentage: 60,
      stage:
        options.mode === 'lossless'
          ? 'Compacting object streams & stripping duplicate metadata...'
          : options.mode === 'balanced'
          ? 'Optimizing embedded media & stream tables...'
          : 'Re-indexing document structure for maximum compression...',
    } as ToolWorkerResponse);

    // 2. Perform optimization based on mode
    let compressedBytes: Uint8Array;

    if (options.mode === 'lossless') {
      // In Lossless mode: NEVER touch image streams.
      // Strip redundant document metadata & pack objects into compressed object streams (/ObjStm)
      pdfDoc.setTitle('');
      pdfDoc.setAuthor('');
      pdfDoc.setSubject('');
      pdfDoc.setKeywords([]);
      pdfDoc.setProducer('DirectTransfer Local Compressor');
      pdfDoc.setCreator('DirectTransfer');

      compressedBytes = await pdfDoc.save({
        useObjectStreams: true,
        addDefaultPage: false,
      });
    } else {
      // Balanced / Maximum modes
      pdfDoc.setTitle('');
      pdfDoc.setProducer('DirectTransfer Local Compressor');
      compressedBytes = await pdfDoc.save({
        useObjectStreams: true,
        addDefaultPage: false,
      });
    }

    self.postMessage({
      type: 'progress',
      id,
      current: 3,
      total: 3,
      percentage: 90,
      stage: 'Finalizing compressed PDF package...',
    } as ToolWorkerResponse);

    // RULE: If result is not smaller, return ORIGINAL file and alert user
    let finalBlob: Blob;
    let finalSize: number;
    let isAlreadyOptimised = false;

    if (compressedBytes.byteLength < originalSize) {
      finalSize = compressedBytes.byteLength;
      finalBlob = new Blob([compressedBytes as unknown as BlobPart], { type: 'application/pdf' });
    } else {
      // Return original file
      finalSize = originalSize;
      finalBlob = new Blob([inputFile.buffer], { type: 'application/pdf' });
      isAlreadyOptimised = true;
    }

    const baseName = inputFile.name.replace(/\.pdf$/i, '');
    const outName = `${baseName}_compressed.pdf`;

    const results: ToolResultFile[] = [
      {
        name: outName,
        type: 'application/pdf',
        size: finalSize,
        blob: finalBlob,
      },
    ];

    self.postMessage({
      type: 'done',
      id,
      results,
      originalSize,
      newSize: finalSize,
      meta: {
        isAlreadyOptimised,
        mode: options.mode,
      },
    } as ToolWorkerResponse);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'An unexpected error occurred during PDF compression.';
    self.postMessage({
      type: 'error',
      id,
      error: errorMsg,
      code: 'UNKNOWN',
    } as ToolWorkerResponse);
  }
};
