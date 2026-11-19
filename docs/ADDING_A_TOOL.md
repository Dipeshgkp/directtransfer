# Adding a Tool to DirectTransfer (Developer Guide)

DirectTransfer features a registry-driven, extensible tool architecture. Adding a new browser-based utility requires **only two steps**:
1. Create a tool directory in `client/src/tools/<tool-id>/`.
2. Add a `ToolDefinition` entry to `client/src/tools/registry.ts`.

All routes, header navigation menus, footer lists, hub cards, and sitemaps are automatically derived from the registry with zero extra configuration.

---

## Architecture Overview

```
client/src/tools/
├── registry.ts              <-- Single Source of Truth
├── _shared/                 <-- Reusable UI, Worker Contract & Hooks
│   ├── ToolLayout.tsx       <-- Standard responsive layout & SEO/JSON-LD
│   ├── ToolDropZone.tsx     <-- Drag & drop zone with file size enforcement
│   ├── FileList.tsx         <-- File preview, reordering, and rotation
│   ├── ProgressBar.tsx      <-- Accessible progress bar with Cancel button
│   ├── ResultCard.tsx       <-- Size comparison, Download, "Send via DirectTransfer"
│   ├── ToolSwitcher.tsx     <-- Compact top navigation tabs
│   ├── useToolWorker.ts     <-- Worker lifecycle & cancellation management
│   ├── workerContract.ts    <-- Standard typed messaging protocol
│   ├── download.ts          <-- Memory-safe browser download dispatcher
│   └── limits.ts            <-- Security caps (200MB, 1000 pages, 100MP)
└── <your-tool-id>/
    ├── index.tsx            <-- Lazy-loaded UI component
    ├── options.tsx          <-- Tool configuration options panel
    └── worker.ts            <-- Background Web Worker (heavy lifting)
```

---

## Step-by-Step Tutorial: Adding a "Rotate PDF" Tool

### Step 1: Create Tool Directory
Create `client/src/tools/rotate-pdf/` with three files:

#### 1. `options.tsx` (Options Panel)
```tsx
import React from 'react';
import { RotateCw } from 'lucide-react';

export interface RotateOptions {
  angle: 90 | 180 | 270;
}

export const RotateOptionsPanel: React.FC<{
  options: RotateOptions;
  onChange: (opt: RotateOptions) => void;
  disabled?: boolean;
}> = ({ options, onChange, disabled }) => (
  <div className="p-4 rounded-xl bg-surface border border-border-subtle">
    <label className="text-xs font-semibold text-text-1 mb-2 block">
      Rotation Angle
    </label>
    <div className="flex gap-2">
      {[90, 180, 270].map((deg) => (
        <button
          key={deg}
          type="button"
          disabled={disabled}
          onClick={() => onChange({ angle: deg as 90 | 180 | 270 })}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
            options.angle === deg
              ? 'bg-emerald-500 text-bg-0 border-emerald-400'
              : 'bg-surface-raised text-text-2 border-border-subtle'
          }`}
        >
          +{deg}°
        </button>
      ))}
    </div>
  </div>
);
```

#### 2. `worker.ts` (Web Worker)
```ts
import { PDFDocument, degrees } from 'pdf-lib';
import { ToolWorkerRequest, ToolWorkerResponse } from '../_shared/workerContract.js';

self.onmessage = async (e: MessageEvent<ToolWorkerRequest<{ angle: number }>>) => {
  const { id, files, options } = e.data;
  const pdfDoc = await PDFDocument.load(files[0].buffer);
  const pages = pdfDoc.getPages();

  pages.forEach((page, i) => {
    self.postMessage({
      type: 'progress',
      id,
      current: i + 1,
      total: pages.length,
      percentage: Math.round(((i + 1) / pages.length) * 100),
      stage: `Rotating page ${i + 1}...`,
    } as ToolWorkerResponse);
    page.setRotation(degrees(page.getRotation().angle + options.angle));
  });

  const pdfBytes = await pdfDoc.save();
  self.postMessage({
    type: 'done',
    id,
    results: [{
      name: `rotated_${files[0].name}`,
      type: 'application/pdf',
      size: pdfBytes.byteLength,
      blob: new Blob([pdfBytes], { type: 'application/pdf' }),
    }],
    originalSize: files[0].size,
    newSize: pdfBytes.byteLength,
  } as ToolWorkerResponse);
};
```

#### 3. `index.tsx` (Lazy Component)
```tsx
import React, { useState } from 'react';
import { getToolById } from '../registry.js';
import { ToolLayout } from '../_shared/ToolLayout.js';
import { ToolDropZone } from '../_shared/ToolDropZone.js';
import { ProgressBar } from '../_shared/ProgressBar.js';
import { ResultCard } from '../_shared/ResultCard.js';
import { useToolWorker } from '../_shared/useToolWorker.js';
import { RotateOptionsPanel, RotateOptions } from './options.js';

export const RotatePdfTool: React.FC<{ onNavigate?: (slug: string) => void }> = ({ onNavigate }) => {
  const tool = getToolById('rotate-pdf')!;
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState<RotateOptions>({ angle: 90 });

  const { isProcessing, progress, results, stats, processFiles, cancel, reset } = useToolWorker({
    workerFactory: () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
  });

  return (
    <ToolLayout tool={tool} onNavigate={onNavigate}>
      {results && stats ? (
        <ResultCard
          results={results}
          originalSize={stats.originalSize}
          newSize={stats.newSize}
          onReset={() => { setFile(null); reset(); }}
          onNavigateHome={() => onNavigate?.('/')}
        />
      ) : (
        <>
          {!file ? (
            <ToolDropZone accept=".pdf" onFilesSelected={(fs) => setFile(fs[0])} />
          ) : (
            <div className="space-y-4">
              <RotateOptionsPanel options={options} onChange={setOptions} disabled={isProcessing} />
              {isProcessing && progress ? (
                <ProgressBar {...progress} onCancel={cancel} />
              ) : (
                <button
                  type="button"
                  onClick={() => processFiles([file], options)}
                  className="px-6 py-2.5 bg-emerald-500 text-bg-0 rounded-xl font-semibold text-xs"
                >
                  Rotate PDF
                </button>
              )}
            </div>
          )}
        </>
      )}
    </ToolLayout>
  );
};

export default RotatePdfTool;
```

---

### Step 2: Register in `client/src/tools/registry.ts`
Open `client/src/tools/registry.ts` and append to `TOOL_REGISTRY`:

```ts
{
  id: 'rotate-pdf',
  slug: '/rotate-pdf',
  title: 'Rotate PDF Online Free (100% Client-Side)',
  shortTitle: 'Rotate PDF',
  description: 'Rotate individual pages or entire PDF files by 90, 180, or 270 degrees in browser RAM.',
  keywords: ['rotate pdf', 'turn pdf pages', 'pdf rotator offline'],
  category: 'organize',
  icon: RotateCw,
  status: 'live', // or 'coming-soon'
  inputTypes: ['application/pdf'],
  acceptExts: '.pdf',
  load: () => import('./rotate-pdf/index.js'),
  howTo: [
    'Drop your PDF file into the box.',
    'Select rotation angle (+90°, +180°, or +270°).',
    'Click "Rotate PDF" to process locally.',
    'Download the rotated PDF or Send via DirectTransfer.',
  ],
  faq: [
    {
      q: 'Are rotated PDFs uploaded to any server?',
      a: 'No. The rotation transformation is performed entirely in your browser using Web Workers.',
    },
  ],
  showInFooter: true,
  showInHeader: true,
  order: 6,
}
```

That's it!
- The tool now appears automatically in the Header "Tools" dropdown.
- The tool appears in the Footer "PDF Tools" column.
- The tool appears on `/tools` (Tools Hub) with search and category filtering.
- Route `/rotate-pdf` is automatically served via code-splitting and dynamic `React.lazy`.
- `npm run build:sitemap` automatically indexes the new URL in `sitemap.xml`.
