import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const marker = 'data-room-cms-bundle="text-v1"';
const roomAsset = /^_astro\/[A-Za-z0-9._-]+\.(?:css|js|woff2|webp)$/;
const assets = Object.freeze([
  ['/cms/assets/_astro/section-templates.js', 'section-templates.js', '_astro/section-templates.js'],
  ['/cms/assets/_astro/room-contract.js', 'room-contract.js', '_astro/room-contract.js'],
  ['/cms/assets/_astro/room-editor.css', 'room-editor.css', '_astro/room-editor.css'],
  ['/cms/assets/_astro/room-editor.js', 'room-editor.js', '_astro/room-editor.js'],
  ['/cms/assets/_astro/room-modules.js', 'room-modules.js', '_astro/room-modules.js'],
  ['/cms/assets/_astro/room-visual.js', 'room-visual.js', '_astro/room-visual.js'],
  ['/cms/assets/_astro/site-preview.js', 'site-preview.js', '_astro/site-preview.js'],
  ['/cms/assets/_astro/room-product.js', 'room-product.js', '_astro/room-product.js'],
  ['/cms/assets/_astro/shop-frame.js', 'shop-frame.js', '_astro/shop-frame.js'],
]);
const refused = ['Udgiv forsiden', 'Redigér webstedet', '/backoffice/cms/platform/', '/api/cms/platform/', 'cms_jdkypb8x'];

// Shoppy builds this page from the shop's own components (tools/vendor-room-preview.mjs). It is taken as it is.
export const roomPreviewSource = fileURLToPath(new URL('../vendor/shoppy/room-preview-v1/', import.meta.url));
export const roomPreviewMarker = 'data-room-preview="v1"';
const previewFile = /^[A-Za-z0-9._-]+\.(?:css|js|woff2|webp|svg|mp4)$/;

/** Reads the preview and refuses one that asks for a file it does not bring, or brings one nobody listed. */
export async function readRoomPreview(directory, extra = []) {
  const page = await readFile(resolve(directory, 'index.html'), 'utf8');
  const names = JSON.parse(await readFile(resolve(directory, 'assets.json'), 'utf8'));
  if (!page.includes(roomPreviewMarker)) throw new Error('The shop preview has another version than this editor.');
  if (!Array.isArray(names) || !names.length || names.some(name => typeof name !== 'string' || !previewFile.test(name)))
    throw new Error('Unexpected file in the shop preview.');
  const present = (await readdir(directory)).filter(name => !['index.html', 'assets.json', ...extra].includes(name)).sort();
  if (JSON.stringify(present) !== JSON.stringify([...names].sort())) throw new Error('The shop preview is not complete.');
  for (const [, address] of page.matchAll(/(?:src|href)="([^"]+)"/g))
    if (!address.startsWith('/cms/assets/preview/') || !names.includes(address.slice('/cms/assets/preview/'.length)))
      throw new Error('The shop preview asks for a file it does not bring: ' + address);
  return { page, files: new Map(await Promise.all(names.map(async name => [name, await readFile(resolve(directory, name))]))) };
}

export async function packageRoomCmsBrowser(source, output, preview = roomPreviewSource) {
  const html = await readFile(resolve(source, 'index.html'), 'utf8');
  if (!html.includes(marker)) throw new Error('The Room editor requires its own bundle, not the MR Software editor.');
  for (const text of refused) if (html.includes(text)) throw new Error('The Room bundle must not carry the MR Software editor.');
  const found = new Map();
  for (const [reference, file, name] of assets) {
    if (!html.includes(reference) || !roomAsset.test(name)) throw new Error('Unexpected Room CMS asset: ' + reference);
    const bytes = await readFile(resolve(source, file));
    const body = bytes.toString('utf8');
    if (!body.trim() || refused.some(text => body.includes(text))) throw new Error('Unexpected Room CMS asset: ' + file);
    found.set(name, bytes);
  }
  // Shoppy storefront assets, b2a11a8. Only these stills and the shop font belong to the private preview.
  for (const file of ['source-sans-3-variable.woff2', 'the-room-mango-pudding-poster.webp',
    'the-room-green-blender-jump-poster.webp', 'the-room-tour-base.webp', 'the-room-tour-cup.webp', 'the-room-tour-ring.webp']) {
    const bytes = await readFile(resolve(source, file));
    if (bytes.toString('ascii', 0, 4) !== (file.endsWith('.woff2') ? 'wOF2' : 'RIFF')) throw new Error('Invalid shop asset: ' + file);
    found.set('_astro/' + file, bytes);
  }
  const licence = await readFile(resolve(source, 'source-sans-3-OFL.txt'));
  for (const file of ['newsreader.woff2', 'geist-variable.woff2']) {
    const font = await readFile(new URL('../assets/fonts/' + file, import.meta.url));
    if (font.subarray(0, 4).toString('ascii') !== 'wOF2') throw new Error('Invalid Room preview font: ' + file);
    found.set('_astro/' + file, font);
  }
  const shop = await readRoomPreview(preview, ['SOURCE.md']);
  for (const [name, bytes] of shop.files) found.set('preview/' + name, bytes);
  await mkdir(output);
  await writeFile(resolve(output, 'source-sans-3-OFL.txt'), licence);
  for (const folder of ['_astro', 'preview']) await mkdir(resolve(output, folder));
  for (const [name, content] of found) await writeFile(resolve(output, name), content);
  await writeFile(resolve(output, 'index.html'), html);
  await writeFile(resolve(output, 'preview.html'), shop.page);
  await writeFile(resolve(output, 'assets.json'), JSON.stringify([...found.keys()].sort()) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) throw new Error('Provide the Room browser source directory and a new destination.');
  await packageRoomCmsBrowser(process.argv[2], process.argv[3]);
}
