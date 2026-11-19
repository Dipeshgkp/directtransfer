import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import live tools from compiled or source registry
// Root URL for DirectTransfer
const BASE_URL = 'https://directtransfer.in';

// Read registry file directly to avoid ts-node dependency
const registryPath = path.resolve(__dirname, '../client/src/tools/registry.ts');
const registryContent = fs.readFileSync(registryPath, 'utf8');

// Extract tool entries with slug and status
const toolMatches = [];
const toolBlockRegex = /id:\s*'([^']+)',[\s\S]*?slug:\s*'([^']+)',[\s\S]*?status:\s*'([^']+)'/g;
let match;
while ((match = toolBlockRegex.exec(registryContent)) !== null) {
  toolMatches.push({
    id: match[1],
    slug: match[2],
    status: match[3],
  });
}

// Filter strictly live tools (exclude 'coming-soon' and 'hidden')
const liveTools = toolMatches.filter((t) => t.status === 'live');

const today = new Date().toISOString().split('T')[0];

const urls = [
  { loc: `${BASE_URL}/`, priority: '1.0', changefreq: 'weekly' },
  { loc: `${BASE_URL}/tools`, priority: '0.9', changefreq: 'weekly' },
  ...liveTools.map((t) => ({
    loc: `${BASE_URL}${t.slug}`,
    priority: '0.8',
    changefreq: 'monthly',
  })),
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

const publicSitemapPath = path.resolve(__dirname, '../client/public/sitemap.xml');
fs.writeFileSync(publicSitemapPath, xml, 'utf8');
console.log(`✓ Generated sitemap.xml with ${urls.length} indexed URLs at ${publicSitemapPath}`);
console.log(`  Live tools included: ${liveTools.map((t) => t.slug).join(', ')}`);
const excludedCount = toolMatches.filter((t) => t.status !== 'live').length;
console.log(`  Excluded coming-soon/hidden tools: ${excludedCount}`);
