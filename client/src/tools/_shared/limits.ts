/**
 * DirectTransfer Client-Side Tool Processing Limits
 * Protects memory and ensures responsive client-side operations.
 */

// 200 MB maximum file size cap per PDF/image
export const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_FILE_SIZE_LABEL = '200 MB';

// Maximum pages per batch to prevent OOM
export const MAX_PDF_PAGES = 1000;

// Maximum pixel count per rendered page (100 Megapixels)
export const MAX_PAGE_PIXELS = 100 * 1000 * 1000;

export const SUPPORTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];

export const SUPPORTED_PDF_TYPES = ['application/pdf'];

/**
 * Checks if a file size exceeds the processing ceiling
 */
export function isFileSizeValid(size: number): boolean {
  return size <= MAX_FILE_SIZE_BYTES;
}

/**
 * Formats byte size into human readable string
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}
