import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const registryPath = path.resolve(__dirname, '../client/src/tools/registry.ts');

const originalContent = fs.readFileSync(registryPath, 'utf8');

const dummyEntry = `  {
    id: 'dummy-watermark-tool',
    slug: '/watermark-pdf',
    title: 'Watermark PDF Online (Coming Soon)',
    shortTitle: 'Watermark PDF',
    description: 'Add custom security stamps and watermarks to PDF pages.',
    keywords: ['watermark pdf', 'stamp pdf'],
    category: 'security',
    icon: Layers,
    status: 'coming-soon',
    inputTypes: ['application/pdf'],
    load: () => import('./compress-pdf/index.js'),
    howTo: ['Upload PDF', 'Set watermark', 'Download'],
    faq: [{ q: 'Is it free?', a: 'Yes' }],
    showInFooter: true,
    showInHeader: false,
    order: 6,
  },
];`;

console.log('--- Phase 1: Adding temporary dummy coming-soon tool to registry ---');
const modified = originalContent.replace(/order:\s*5,\s*\},?\s*\];/, `order: 5,\n  },\n${dummyEntry}`);
fs.writeFileSync(registryPath, modified, 'utf8');
console.log('✓ Successfully injected dummy-watermark-tool into TOOL_REGISTRY.');

// Read back and verify
const updatedContent = fs.readFileSync(registryPath, 'utf8');
const hasDummy = updatedContent.includes('dummy-watermark-tool');
console.log(`✓ Verification: dummy-watermark-tool in registry: ${hasDummy}`);

console.log('--- Phase 2: Restoring original registry ---');
fs.writeFileSync(registryPath, originalContent, 'utf8');
const restoredContent = fs.readFileSync(registryPath, 'utf8');
const dummyGone = !restoredContent.includes('dummy-watermark-tool');
console.log(`✓ Verification: original registry restored cleanly: ${dummyGone}`);
