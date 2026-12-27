import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { agentProductIds, renderAzureHomepagePreview } from './azure-minimum-pages.mjs';
import { renderAzureProductPage } from './azure-product-pages.mjs';
import { filledPlaces } from '../cms/site-media-slots.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const previewAsset = /^(?:css\/(?:site|homepage-design-v05|azure-minimum|homepage|brand-tokens|mappy-order)\.css|assets\/fonts\/[A-Za-z0-9._-]+\.woff2|assets\/hero\/editorial\/workslip-wide\.6c8cadfa56e8\.webp|assets\/images\/(?:brand\/(?:mr-mark|favicon)\.svg|home\/(?:rasmus|mahad)\.jpg|stories\/shipment\/(?:ready|ramp|transit|received)(?:-mobile)?\.webp|stories\/workslip\/(?:filey-frame|sagsdetaljer)\.webp))$/;
const previewName = 'homepage-preview/';
const page = '/backoffice/cms/platform/';
const assetBase = page + 'assets/';
const safeAsset = /^(?:_astro\/[A-Za-z0-9._-]+\.(?:css|js|mjs)|assets\/fonts\/[A-Za-z0-9._-]+\.woff2)$/;
const assetReference = /(?:["'])(\/_astro\/[A-Za-z0-9._-]+\.(?:css|js|mjs))(?=["'])/g;

const encode = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function bundleLayoutPreview(html, template) {
  return html.replace('data-layout-preview="unpackaged"', () => 'data-layout-preview="bundled" ' +
    ['da', 'en'].map(locale => 'data-layout-' + locale + '="' + encode(template(locale)) + '"').join(' '));
}

export async function packageAzurePlatformCms(source, output) {
  const html = await readFile(resolve(source, page.slice(1), 'index.html'), 'utf8');
  const pending = [...new Set([...html.matchAll(assetReference)].map(match => match[1].slice(1)))];
  if (!pending.some(name => /\.(?:js|mjs)$/.test(name))) throw new Error('Platform CMS browser script was not built.');
  const found = new Map();
  while (pending.length) {
    const name = pending.shift();
    if (found.has(name)) continue;
    if (!safeAsset.test(name)) throw new Error('Unexpected CMS asset: ' + name);
    const bytes = await readFile(resolve(source, name));
    if (name.endsWith('.woff2')) {
      found.set(name, bytes);
      continue;
    }
    let body = bytes.toString('utf8');
    const locate = value => {
      const url = new URL(value, 'https://build.invalid/' + name);
      if (url.origin !== 'https://build.invalid' || url.search || url.hash || !safeAsset.test(url.pathname.slice(1)))
        throw new Error('Unsupported CMS asset dependency: ' + value);
      const dependency = url.pathname.slice(1);
      pending.push(dependency);
      return assetBase + dependency;
    };
    if (name.endsWith('.css')) {
      body = body.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (original, value) =>
        value.startsWith('data:') ? original : 'url("' + locate(value) + '")');
    } else {
      body = body.replace(/(\b(?:from\s*|import\s*(?:\(\s*)?))(["'])(\.{1,2}\/[^"']+|\/_astro\/[^"']+)\2/g,
        (_whole, prefix, quote, value) => prefix + quote + locate(value) + quote);
    }
    found.set(name, body);
  }
  const marker = 'data-layout-preview="unpackaged"';
  let packagedHtml = html;
  if (html.includes(marker)) {
    const snapshot = JSON.parse(await readFile(resolve(repository, 'tools/azure-homepage-content.json'), 'utf8'));
    const queue = [];
    const rewrite = path => {
      if (!path.startsWith('/') || !previewAsset.test(path.slice(1))) throw new Error('Unsupported homepage preview asset: ' + path);
      queue.push(path.slice(1));
      return assetBase + previewName + path.slice(1);
    };
    const template = locale => renderAzureHomepagePreview(locale, snapshot, rewrite);
    const products = agentProductIds.map(id => [id, renderAzureProductPage('da', id, snapshot, { previewAsset: rewrite })]);
    const filled = [template('da'), ...products.map(([, body]) => body)].flatMap(filledPlaces);
    packagedHtml = bundleLayoutPreview(html, template)
      .replace('data-media-preview="unpackaged"', () => 'data-media-preview="bundled" data-filled="' + filled.join(' ') + '" ' +
        products.map(([id, body]) => 'data-page-' + id + '="' + encode(body) + '"').join(' '));
    while (queue.length) {
      const file = queue.shift(), name = previewName + file;
      if (found.has(name)) continue;
      const bytes = await readFile(resolve(repository, file));
      found.set(name, file.endsWith('.css') ? bytes.toString('utf8').replace(
        /url\(\s*["']?([^"')]+)["']?\s*\)/g,
        (original, path) => path.startsWith('data:') ? original : 'url("' + rewrite(path) + '")') : bytes);
    }
  }
  await mkdir(output);
  for (const [name, content] of found) {
    const destination = resolve(output, name);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  await writeFile(resolve(output, 'index.html'), packagedHtml.replace(assetReference,
    (match, ref) => match[0] + assetBase + ref.slice(1)));
  await writeFile(resolve(output, 'assets.json'), JSON.stringify([...found.keys()].sort()) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) throw new Error('Provide the Astro output directory and a new destination.');
  await packageAzurePlatformCms(process.argv[2], process.argv[3]);
}
