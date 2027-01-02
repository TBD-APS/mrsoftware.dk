import { copyFile, mkdir, readdir, lstat, rm, writeFile, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { a2aCatalogEntry, a2aDiscoveryFiles } from './azure-a2a.mjs';
import { mcpCatalogEntry, mcpDiscoveryFiles } from './azure-mcp.mjs';
import { publicKnowledgeManifest, publicKnowledgePath } from './azure-public-knowledge.mjs';

// The two catalogs that list what agents can use, both served by tools/azure-public-origin.mjs:
// the AI Catalog (the MCP server, the A2A agent and the agent skill) and the RFC 9727 API catalog (the two endpoints).
const site = 'https://mrsoftware.dk';
const skillUrl = site + '/.well-known/agent-skills/mr-software/SKILL.md';
const aiCatalog = {
  specVersion: '0.9', host: { displayName: 'MR Software' },
  entries: [mcpCatalogEntry, a2aCatalogEntry, {
    identifier: 'urn:air:mrsoftware.dk:website:public-knowledge', displayName: 'MR Software public knowledge',
    type: 'application/json', url: site + publicKnowledgePath,
    representativeQueries: ['Who is on the MR Software team?', 'What are the product features?'],
  }, {
    identifier: 'urn:air:mrsoftware.dk:website:skill', displayName: 'MR Software agent skill',
    type: 'application/agent-skills+md', url: skillUrl,
    representativeQueries: ['Where are MR Software\'s products described?', 'How should an agent contact MR Software?'],
  }],
};
const endpoint = (anchor, description, type) => ({
  anchor,
  'service-desc': [{ href: description, type }],
  'service-doc': [{ href: skillUrl, type: 'text/markdown' }],
  status: [{ href: site + '/health', type: 'application/json' }],
});
const apiCatalog = { linkset: [
  endpoint(site + '/mcp', site + '/mcp/server-card', 'application/mcp-server-card+json'),
  endpoint(site + '/a2a', site + '/.well-known/agent-card.json', 'application/json'),
  endpoint(site + publicKnowledgePath, site + publicKnowledgePath, 'application/json'),
] };
const agentCatalogFiles = [
  ['.well-known/ai-catalog.json', JSON.stringify(aiCatalog, null, 2) + '\n'],
  ['.agent/api-catalog.json', JSON.stringify(apiCatalog, null, 2) + '\n'],
];
import { renderAzureContactPages } from './azure-contact-page.mjs';
import { renderAzureMinimumPages } from './azure-minimum-pages.mjs';
import { renderAzureProductPages } from './azure-product-pages.mjs';

const sourceRoot = fileURLToPath(new URL('../', import.meta.url));
export const publicTrees = [
  'assets', 'cases', 'contact', 'css', 'da', 'data-deletion', 'demo', 'foodtrader', 'images',
  'integrations', 'js', 'privacy-policy', 'products', 'research', 'roadmap',
  'sikkerhed-og-dataprivatliv', 'status', 'stories', 'terms-of-service',
];
export const publicFiles = [
  '404.html', 'index.html', 'favicon.ico', 'ping.json', 'data/links.json', 'data/operations-center.json',
  'data/site-content.json', 'data/social-links.json', 'data/world-map.json', 'data/world-scenes.json',
  'data/world-scenes.points.json',
];
const publicTypes = new Set([
  '.html', '.css', '.js', '.json', '.txt', '.svg', '.ico', '.png', '.jpeg', '.jpg', '.webp', '.avif',
  '.woff2', '.mp4', '.webm', '.pdf', '.csv', '.docx', '.xlsx', '.pptx',
]);

// Only copy explicit public web assets. Do not copy the checkout, a private build directory,
// or a symlink out of an approved directory. The destination must be new.
const minimumAssets = [
  'assets/fonts', 'assets/images/brand/mr-mark.svg', 'assets/images/brand/favicon.svg',
  'assets/images/home/rasmus.jpg', 'assets/images/home/mahad.jpg',
  'assets/images/stories/shipment/ready.webp', 'assets/images/stories/shipment/ready-mobile.webp',
  'assets/images/stories/shipment/ramp.webp', 'assets/images/stories/shipment/ramp-mobile.webp',
  'assets/images/stories/shipment/transit.webp', 'assets/images/stories/shipment/transit-mobile.webp',
  'assets/images/stories/shipment/received.webp', 'assets/images/stories/shipment/received-mobile.webp',
  'assets/images/stories/workslip/sagsdetaljer.webp',
  'css/brand-tokens.css', 'css/site.css', 'css/homepage-design-v05.css', 'css/azure-minimum.css', 'css/mappy-order.css',
  // The front page's read-only agent tools and the served copy of @mr-software/webmcp they import.
  'css/homepage.css', 'js/homepage.js', 'js/shipment-hero.js', 'js/shipment-route.js',
  'assets/images/stories/shipment/parcel.webp', 'assets/hero/editorial/workslip-wide.6c8cadfa56e8.webp',
  'js/agent-tools.js', 'js/webmcp/index.js',
  // Every page's consent banner, which loads our ad tags only after the visitor allows it.
  'js/consent.js',
  // Every page's motion: the served copy of @mr-software/delight, which stores and sends nothing.
  'js/motion.js', 'js/delight/index.js', 'js/delight/motion.js', 'css/delight.css',
  // The contact page's form.
  'js/contact.js',
  'css/parcel.css', 'css/mappy-checkpoints.css', 'js/parcel.js', 'js/mappy/checkpoints.js', 'js/mappy/earth.js',
];

export async function packageAzurePublic(output, source = sourceRoot, { profile = 'candidate', homepageSnapshot, whatsapp, openAi } = {}) {
  if (!['candidate', 'minimum'].includes(profile)) throw new Error('Unknown public bundle profile.');
  if (homepageSnapshot !== undefined && profile !== 'minimum') throw new Error('Homepage content requires the minimum profile.');
  if (whatsapp !== undefined && profile !== 'minimum') throw new Error('A WhatsApp number requires the minimum profile.');
  if (openAi !== undefined && profile !== 'minimum') throw new Error('The OpenAI pixel requires the minimum profile.');
  const root = resolve(source);
  const target = resolve(output);
  if (target === root || target.startsWith(root + sep)) throw new Error('Package outside the source checkout.');
  await mkdir(target);
  let files = 0;
  async function copy(relative) {
    const from = join(root, relative);
    const metadata = await lstat(from);
    if (metadata.isSymbolicLink()) throw new Error('The public bundle does not accept symbolic links.');
    if (metadata.isDirectory()) {
      for (const name of (await readdir(from)).sort()) {
        if (!name.startsWith('.') && !['backoffice', 'dashboard', '_development', 'locales'].includes(name))
          await copy(relative + '/' + name);
      }
    } else if (metadata.isFile() && publicTypes.has(extname(relative).toLowerCase())) {
      const to = join(target, relative);
      await mkdir(dirname(to), { recursive: true });
      await copyFile(from, to);
      files += 1;
    }
  }
  try {
    if (profile === 'minimum') {
      for (const relative of minimumAssets) await copy(relative);
      const publicSnapshot = homepageSnapshot ?? JSON.parse(await readFile(join(root,'tools/azure-homepage-content.json'),'utf8'));
      const knowledgeFile = ['.agent/public-knowledge.json', JSON.stringify(publicKnowledgeManifest(publicSnapshot,{whatsapp}))+'\n'];
      for (const [relative, html] of [...await renderAzureMinimumPages(root, publicSnapshot, { whatsapp, openAi }),
        ...await renderAzureProductPages(root, publicSnapshot, { whatsapp, openAi }), ...renderAzureContactPages({ openAi }), ...mcpDiscoveryFiles, ...a2aDiscoveryFiles,
        ...agentCatalogFiles, knowledgeFile]) {
        const to = join(target, relative);
        await mkdir(dirname(to), { recursive: true });
        await writeFile(to, html, { flag: 'wx' });
        files += 1;
      }
    } else {
      for (const relative of [...publicTrees, ...publicFiles]) await copy(relative);
    }
    if (!files) throw new Error('Empty website bundle.');
  } catch (error) {
    // The destination was created above, so a failed run removes its partial bundle and a retry can start again.
    await rm(target, { recursive: true, force: true });
    throw error;
  }
  return files;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Provide a new bundle destination.');
  console.log('Packaged public website assets:', await packageAzurePublic(process.argv[2], undefined, { profile: process.env.MR_PUBLIC_PROFILE ?? 'candidate' }));
}
