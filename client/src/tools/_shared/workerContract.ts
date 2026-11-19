/**
 * DirectTransfer Standard Web Worker Protocol Contract
 * All client-side tools adhere to this typed message contract.
 */

export interface ToolInputFile {
  name: string;
  type: string;
  size: number;
  buffer: ArrayBuffer;
  rotation?: number; // for images
}

export interface ToolWorkerRequest<O = unknown> {
  id: string;
  action: 'process' | 'cancel';
  files: ToolInputFile[];
  options: O;
}

export interface ToolResultFile {
  name: string;
  type: string;
  size: number;
  blob: Blob;
  previewUrl?: string;
}

export type ToolWorkerResponse =
  | {
      type: 'progress';
      id: string;
      current: number;
      total: number;
      percentage: number;
      stage: string;
    }
  | {
      type: 'done';
      id: string;
      results: ToolResultFile[];
      originalSize: number;
      newSize: number;
      meta?: Record<string, unknown>;
    }
  | {
      type: 'error';
      id: string;
      error: string;
      code?: 'CORRUPT' | 'PASSWORD_PROTECTED' | 'TOO_LARGE' | 'UNSUPPORTED' | 'CANCELLED' | 'UNKNOWN';
    };
