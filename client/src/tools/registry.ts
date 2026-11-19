import React from 'react';
import {
  FileArchive,
  Image,
  FileImage,
  LucideIcon,
} from 'lucide-react';

export type ToolCategory = 'optimize' | 'convert' | 'organize' | 'edit' | 'security';
export type ToolStatus = 'live' | 'coming-soon' | 'hidden';

export interface ToolFaq {
  q: string;
  a: string;
}

export interface ToolDefinition {
  id: string;
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
  category: ToolCategory;
  icon: LucideIcon;
  status: ToolStatus;
  inputTypes: string[];
  acceptExts?: string;
  load: () => Promise<{ default: React.ComponentType }>;
  howTo: string[];
  faq: ToolFaq[];
  showInFooter: boolean;
  showInHeader: boolean;
  order: number;
}

/**
 * Flag to toggle PDF tools dropdown visibility in the main navigation header
 */
export const SHOW_TOOLS_IN_HEADER = true;

/**
 * Master Registry of DirectTransfer Client-Side Tools
 * All navigation menus, footers, hub grids, sitemaps, and route mappings
 * are dynamically generated from this array.
 */
export const TOOL_REGISTRY: ToolDefinition[] = [
  {
    id: 'compress-pdf',
    slug: '/compress-pdf',
    title: 'Compress PDF Online (100% In-Browser & Private)',
    shortTitle: 'Compress PDF',
    description: 'Reduce PDF file size locally in your browser. Choose between lossless object stream optimization, balanced image downsampling, or maximum raster compression.',
    keywords: ['compress pdf', 'reduce pdf size', 'shrink pdf', 'pdf compressor offline', 'private pdf compression'],
    category: 'optimize',
    icon: FileArchive,
    status: 'live',
    inputTypes: ['application/pdf'],
    acceptExts: '.pdf',
    load: () => import('./compress-pdf/index.js'),
    howTo: [
      'Drop or select your PDF file (up to 200 MB).',
      'Select a compression mode: Lossless (safe), Balanced, or Maximum.',
      'Click "Compress PDF" to run Web Worker processing.',
      'Download your optimized PDF or beam it immediately via DirectTransfer.',
    ],
    faq: [
      {
        q: 'Are my PDF files uploaded to any server for compression?',
        a: 'No. All parsing, object rewriting, and image compression execute 100% locally on your device inside a dedicated Web Worker. Zero bytes leave your browser.',
      },
      {
        q: 'What is the difference between Lossless, Balanced, and Maximum modes?',
        a: 'Lossless preserves every pixel and removes unused metadata/streams. Balanced downsamples embedded photos to target DPI while keeping text sharp and searchable. Maximum rasterizes entire pages into high-efficiency JPEGs.',
      },
      {
        q: 'Will my PDF ever get larger after compression?',
        a: 'Never. If a PDF is already optimized and our compression does not reduce its size, DirectTransfer returns the untouched original file and alerts you.',
      },
    ],
    showInFooter: true,
    showInHeader: true,
    order: 1,
  },
  {
    id: 'image-to-pdf',
    slug: '/image-to-pdf',
    title: 'Convert Images to PDF (Lossless & High Quality)',
    shortTitle: 'Image to PDF',
    description: 'Convert JPG, PNG, and WebP images into a pristine, unified PDF. Raw JPEG bytes are embedded byte-identical without re-compression or quality loss.',
    keywords: ['image to pdf', 'jpg to pdf', 'png to pdf', 'photos to pdf', 'offline image converter'],
    category: 'convert',
    icon: Image,
    status: 'live',
    inputTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
    acceptExts: '.jpg,.jpeg,.png,.webp,.heic,.heif',
    load: () => import('./image-to-pdf/index.js'),
    howTo: [
      'Select or drag and drop one or multiple images.',
      'Reorder, rotate, or delete pages to organize your document.',
      'Choose page format (A4, Letter, Fit to image), orientation, and margins.',
      'Click "Convert to PDF" to generate the document entirely in RAM.',
    ],
    faq: [
      {
        q: 'Does converting JPEG to PDF reduce photo quality?',
        a: 'No. DirectTransfer embeds original JPEG binary data directly into the PDF DCTDecode stream without decoding to a canvas or re-encoding. The embedded image is bit-for-bit identical to your original.',
      },
      {
        q: 'Can I combine multiple pictures into one PDF file?',
        a: 'Yes. You can drag and drop dozens of photos, rearrange their order, rotate individual pages, and combine them into a single PDF.',
      },
      {
        q: 'Are HEIC files from iPhone supported?',
        a: 'HEIC decoding depends on native browser support. For browsers without native HEIC decoders, a clear notification is displayed advising converting to JPG first.',
      },
    ],
    showInFooter: true,
    showInHeader: true,
    order: 2,
  },
  {
    id: 'pdf-to-jpg',
    slug: '/pdf-to-jpg',
    title: 'Convert PDF to JPG / PNG Images (High Resolution)',
    shortTitle: 'PDF to JPG',
    description: 'Extract PDF pages as crisp JPG or PNG images. Render at 72, 150, or 300 DPI directly in browser memory with multi-page ZIP export.',
    keywords: ['pdf to jpg', 'pdf to image', 'convert pdf to png', 'extract pdf pages as images', 'pdf to jpg 300 dpi'],
    category: 'convert',
    icon: FileImage,
    status: 'live',
    inputTypes: ['application/pdf'],
    acceptExts: '.pdf',
    load: () => import('./pdf-to-jpg/index.js'),
    howTo: [
      'Upload your PDF document.',
      'Select resolution (72, 150, or 300 DPI) and image format (JPG or PNG).',
      'Choose whether to render all pages or select specific page ranges.',
      'Click "Convert to Images" to render via sandboxed Web Worker.',
      'Download individual pages or a single combined ZIP archive.',
    ],
    faq: [
      {
        q: 'What resolution should I choose for PDF to JPG?',
        a: '72 DPI is ideal for lightweight web sharing and email attachments. 150 DPI provides balanced quality for presentations and tablet viewing. 300 DPI delivers ultra-sharp print-ready quality.',
      },
      {
        q: 'How does DirectTransfer protect memory with large multi-page PDFs?',
        a: 'Pages are rendered sequentially with strict 100 MP safeguards. The output ZIP archive is built iteratively so large documents never crash your browser tab.',
      },
      {
        q: 'Can I extract password-protected PDFs?',
        a: 'Encrypted PDFs require the password to unlock. DirectTransfer alerts you with a clear notice if a document is password protected.',
      },
    ],
    showInFooter: true,
    showInHeader: true,
    order: 3,
  },
];

/**
 * Accessor Helpers
 */
export function getAllTools(): ToolDefinition[] {
  return [...TOOL_REGISTRY].sort((a, b) => a.order - b.order);
}

export function getLiveTools(): ToolDefinition[] {
  return TOOL_REGISTRY.filter((t) => t.status === 'live').sort((a, b) => a.order - b.order);
}

export function getFooterTools(): ToolDefinition[] {
  return TOOL_REGISTRY.filter((t) => t.showInFooter).sort((a, b) => a.order - b.order);
}

export function getHeaderTools(): ToolDefinition[] {
  return TOOL_REGISTRY.filter((t) => t.showInHeader && t.status === 'live').sort((a, b) => a.order - b.order);
}

export function getToolBySlug(slug: string): ToolDefinition | undefined {
  const clean = slug.startsWith('/') ? slug : `/${slug}`;
  return TOOL_REGISTRY.find((t) => t.slug === clean);
}

export function getToolById(id: string): ToolDefinition | undefined {
  return TOOL_REGISTRY.find((t) => t.id === id);
}

export function getSitemapTools(): ToolDefinition[] {
  // Only live tools are indexed in sitemaps (coming-soon and hidden are strictly excluded)
  return TOOL_REGISTRY.filter((t) => t.status === 'live').sort((a, b) => a.order - b.order);
}
