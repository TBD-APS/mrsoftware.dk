import { copyFile, mkdir, readdir, lstat, rm } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
export async function packageAzurePublic(output, source = sourceRoot) {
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
    for (const relative of [...publicTrees, ...publicFiles]) await copy(relative);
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
  console.log('Packaged public website assets:', await packageAzurePublic(process.argv[2]));
}
