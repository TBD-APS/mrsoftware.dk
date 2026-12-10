import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startCommercialSite } from '../tests/helpers/commercial-http.mjs';
import { wrapCommercialApplication } from '../commercial/server/assets.mjs';

// Local executable only: no environment setting can select this identity in the
// production entrypoint. The reused fixture binds exclusively to IPv4 loopback.
const previewSubject = '00000000-0000-4000-8000-00000000000a';

export async function startCommercialPreview() {
  const root = fileURLToPath(new URL('../.commercial-dist/', import.meta.url));
  const assetOverrides = new Map();
  for (const file of await readdir(root, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const html = await readFile(path.join(root, file), 'utf8');
    const banner = '<p data-local-preview role="note" style="margin:0;padding:8px 16px;font:14px system-ui;border-bottom:1px solid currentColor">Local preview · Synthetic examples · Changes end when this preview stops.</p>';
    const pathname = '/' + file.split(path.sep).join('/').replace(/index\.html$/, '');
    assetOverrides.set(pathname, html.replace(/(<body\b[^>]*>)/i, '$1' + banner));
  }
  const site = await startCommercialSite({
    root, assetOverrides, editorial: true,
    verifyIdentity: async () => ({ sub: previewSubject }),
    bindings: {
      BACKOFFICE_PEOPLE: `${previewSubject}=preview-owner@example.test`,
      CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_EDITOR_SUBJECTS: previewSubject,
    },
  });
  const original = { fetch: site.app.fetch.bind(site.app) };
  site.app.fetch = wrapCommercialApplication(original).fetch;
  return site;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = await startCommercialPreview();
  console.log(`Local preview · synthetic examples\nDemos: ${site.base}\nPrices: ${site.base}pricing/\nCMS: ${site.privateBase}backoffice/\nFeature flags: ${site.privateBase}backoffice/feature-flags/\nLoopback only. Ctrl+C stops the preview and discards its drafts.`);
  let closing = false;
  const close = async () => { if (closing) return; closing = true; await site.close(); };
  process.once('SIGINT', close); process.once('SIGTERM', close);
}
