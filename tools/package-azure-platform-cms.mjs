import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const page = '/backoffice/cms/platform/';
const assetBase = page + 'assets/';
const safeAsset = /^(?:_astro\/[A-Za-z0-9._-]+\.(?:css|js|mjs)|assets\/fonts\/[A-Za-z0-9._-]+\.woff2)$/;
const assetReference = /(?:["'])(\/_astro\/[A-Za-z0-9._-]+\.(?:css|js|mjs))(?=["'])/g;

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
  await mkdir(output);
  for (const [name, content] of found) {
    const destination = resolve(output, name);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  await writeFile(resolve(output, 'index.html'), html.replace(assetReference,
    (match, ref) => match[0] + assetBase + ref.slice(1)));
  await writeFile(resolve(output, 'assets.json'), JSON.stringify([...found.keys()].sort()) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 4) throw new Error('Provide the Astro output directory and a new destination.');
  await packageAzurePlatformCms(process.argv[2], process.argv[3]);
}
