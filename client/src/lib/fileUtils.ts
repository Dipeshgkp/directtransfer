import JSZip from 'jszip';
import { ReceivedFile } from '../types.js';

/**
 * Robust Filename Sanitizer:
 * - Strips directory traversal (../, ..\)
 * - Strips null bytes and control characters
 * - Strips Unicode bidi overrides (RLO \u202E, etc.)
 * - Strips invalid filesystem characters: <>:"/\|?*
 * - Prevents Windows reserved device names (CON, PRN, AUX, NUL, COM1-9, LPT1-9)
 * - Limits length to 255 characters
 * - Ensures safe fallback name if completely stripped
 */
export function sanitizeFilename(rawName: string): string {
  if (!rawName || typeof rawName !== 'string') {
    return `directtransfer_file_${Date.now()}`;
  }

  // Remove leading/trailing whitespace
  let name = rawName.trim();

  // Strip Unicode bidirectional overrides (RLO, LRO, etc.) used to disguise extensions
  // \u202A (LRE), \u202B (RLE), \u202C (PDF), \u202D (LRO), \u202E (RLO), \u2066-\u2069 (directional isolates)
  name = name.replace(/[\u202A-\u202E\u2066-\u2069]/g, '');

  // Strip path traversal and absolute path prefixes
  name = name.replace(/^([a-zA-Z]:|[\\/])+/g, '');
  name = name.replace(/(\.\.[\\/])+/g, '');
  name = name.replace(/[\\/]/g, '_');

  // Strip control characters & null bytes (0x00 - 0x1F, 0x7F)
  name = name.replace(/[\x00-\x1F\x7F]/g, '');

  // Strip invalid filename characters
  name = name.replace(/[<>:"|?*]/g, '_');

  // Check for reserved Windows filenames
  const reservedRegex = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  if (reservedRegex.test(name)) {
    name = `safe_${name}`;
  }

  // Prevent hidden file dots at start if desired or excessive dots
  name = name.replace(/^\.+/, '');

  // Truncate to 255 chars preserving extension
  if (name.length > 255) {
    const extIndex = name.lastIndexOf('.');
    if (extIndex !== -1 && extIndex > name.length - 15) {
      const ext = name.slice(extIndex);
      name = name.slice(0, 255 - ext.length) + ext;
    } else {
      name = name.slice(0, 255);
    }
  }

  return name.trim() || `directtransfer_file_${Date.now()}`;
}

export interface FileSafetyReport {
  isDangerous: boolean;
  isExecutable: boolean;
  hasDoubleExtension: boolean;
  reason?: string;
  sanitizedName: string;
}

const EXECUTABLE_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'ps1', 'vbs', 'vbe', 'scr',
  'com', 'pif', 'application', 'gadget', 'msp', 'hta', 'cpl',
  'msc', 'jar', 'apk', 'dmg', 'pkg', 'deb', 'rpm', 'appimage',
  'sh', 'bash', 'zsh', 'command',
]);

const DOCUMENT_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp3', 'mp4',
  'zip', 'rar', '7z', 'tar', 'gz', 'txt', 'csv',
]);

/**
 * Validates file safety for receiver:
 * - Flags dangerous script/executable extensions
 * - Detects deceptive double extensions (e.g. invoice.pdf.exe)
 */
export function checkFileSafety(filename: string): FileSafetyReport {
  const sanitized = sanitizeFilename(filename);
  const parts = sanitized.toLowerCase().split('.').filter(Boolean);

  if (parts.length <= 1) {
    return {
      isDangerous: false,
      isExecutable: false,
      hasDoubleExtension: false,
      sanitizedName: sanitized,
    };
  }

  const finalExt = parts[parts.length - 1];
  const isExecutable = EXECUTABLE_EXTENSIONS.has(finalExt);

  // Check for double extension where previous part looks like a document/image (e.g. photo.jpg.exe)
  let hasDoubleExtension = false;
  if (parts.length >= 3 && isExecutable) {
    const secondLastExt = parts[parts.length - 2];
    if (DOCUMENT_EXTENSIONS.has(secondLastExt)) {
      hasDoubleExtension = true;
    }
  }

  const isDangerous = isExecutable || hasDoubleExtension;
  let reason: string | undefined;
  if (hasDoubleExtension) {
    reason = `Deceptive double extension detected (.${parts[parts.length - 2]}.${finalExt}). High security risk.`;
  } else if (isExecutable) {
    reason = `Executable/script format (.${finalExt}). May execute code on your device.`;
  }

  return {
    isDangerous,
    isExecutable,
    hasDoubleExtension,
    reason,
    sanitizedName: sanitized,
  };
}

/**
 * Formats byte size into human readable string (KB, MB, GB)
 */
export function formatBytes(bytes: number, decimals = 1): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

/**
 * Formats transfer speed into MB/s or KB/s
 */
export function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec < 1024) return `${bytesPerSec.toFixed(0)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

/**
 * Formats remaining seconds into friendly ETA
 */
export function formatEta(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return 'Calculating...';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `${mins}m ${secs}s`;
}

/**
 * Triggers a native browser file download
 */
export function triggerFileDownload(blob: Blob, rawFilename: string): void {
  const safeName = sanitizeFilename(rawFilename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000); // 1 min buffer
}

/**
 * Bundles multiple files into a single ZIP archive using JSZip
 */
export async function bundleFilesAsZip(
  files: ReceivedFile[]
): Promise<Blob> {
  const zip = new JSZip();

  // Keep track of names to prevent duplicates inside zip
  const nameCounts: Record<string, number> = {};

  for (const file of files) {
    let zipPath = file.relativePath
      ? file.relativePath.replace(/^[/\\]+/, '').replace(/\.\.[/\\]/g, '')
      : sanitizeFilename(file.name);

    if (nameCounts[zipPath]) {
      nameCounts[zipPath]++;
      const extIndex = zipPath.lastIndexOf('.');
      if (extIndex !== -1) {
        zipPath = `${zipPath.slice(0, extIndex)} (${nameCounts[zipPath]})${zipPath.slice(extIndex)}`;
      } else {
        zipPath = `${zipPath} (${nameCounts[zipPath]})`;
      }
    } else {
      nameCounts[zipPath] = 1;
    }

    zip.file(zipPath, file.blob);
  }

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
