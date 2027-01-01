import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const marker = 'data-room-cms-bundle="text-v1"';
const roomAsset = /^_astro\/[A-Za-z0-9._-]+\.(?:css|js|woff2|webp)$/;
const assets = Object.freeze([
  ['/cms/assets/_astro/section-templates.js', 'section-templates.js', '_astro/section-templates.js'],
  ['/cms/assets/_astro/room-contract.js', 'room-contract.js', '_astro/room-contract.js'],
  ['/cms/assets/_astro/room-rich-text.js', 'room-rich-text.js', '_astro/room-rich-text.js'],
  ['/cms/assets/_astro/room-editor.css', 'room-editor.css', '_astro/room-editor.css'],
  ['/cms/assets/_astro/room-editor.js', 'room-editor.js', '_astro/room-editor.js'],
  ['/cms/assets/_astro/room-modules.js', 'room-modules.js', '_astro/room-modules.js'],
  ['/cms/assets/_astro/room-visual.js', 'room-visual.js', '_astro/room-visual.js'],
  ['/cms/assets/_astro/site-preview.js', 'site-preview.js', '_astro/site-preview.js'],
  ['/cms/assets/_astro/room-product.js', 'room-product.js', '_astro/room-product.js'],
  ['/cms/assets/_astro/shop-frame.js', 'shop-frame.js', '_astro/shop-frame.js'],
  ['/cms/assets/_astro/open-backoffice.js', 'open-backoffice.js', '_astro/open-backoffice.js'],
]);
const refused = ['Udgiv forsiden', 'Redigér webstedet', '/backoffice/cms/platform/', '/api/cms/platform/', 'cms_jdkypb8x'];

export async function packageRoomCmsBrowser(source, output) {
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
  await mkdir(output);
  await writeFile(resolve(output, 'source-sans-3-OFL.txt'), licence);
  await mkdir(resolve(output, '_astro'));
  for (const [name, content] of found) await writeFile(resolve(output, name), content);
  await writeFile(resolve(output, 'index.html'), html);
  await writeFile(resolve(output, 'assets.json'), JSON.stringify([...found.keys()].sort()) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) throw new Error('Provide the Room browser source directory and a new destination.');
  await packageRoomCmsBrowser(process.argv[2], process.argv[3]);
}
