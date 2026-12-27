import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vendoredPackage } from './vendored-package.mjs';

// This site loads no npm packages at runtime, so these served copies come from the archive that
// boney-packages.json lists.
const id = '@mr-software/delight';
export const SERVED_CSS = 'css/delight.css';
export const SERVED_SCRIPT = 'js/delight/index.js';
// index.js imports this file, so both are served from the same folder.
export const SERVED_MOTION = 'js/delight/motion.js';
const header = version => `/* Served copy of ${id} ${version}: src/delight.css, from vendor/delight.
   Written by \`node tools/delight.mjs --write\`. tests/delight.test.mjs keeps it equal to the
   vendored archive, so do not edit it here. The site's own colours are in css/site.css. */
`;

const fail = message => { throw new Error('Delight: ' + message); };
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The exact bytes each served file must hold, made from the verified archive.
export function servedFiles({ version, files }) {
  const part = name => files.get('src/' + name) ?? fail('archive has no src/' + name);
  return new Map([
    [SERVED_CSS, Buffer.concat([Buffer.from(header(version)), part('delight.css')])],
    [SERVED_SCRIPT, part('index.js')],
    [SERVED_MOTION, part('motion.js')],
  ]);
}

export async function checkServed(root = defaultRoot) {
  const served = servedFiles(await vendoredPackage(id, root));
  for (const [relative, expected] of served) {
    const actual = await readFile(resolve(root, relative)).catch(() => null);
    if (!actual?.equals(expected)) fail(relative + ' differs from the verified package. Run `node tools/delight.mjs --write`.');
  }
  return served;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    const served = servedFiles(await vendoredPackage(id, defaultRoot));
    for (const [relative, bytes] of served) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
  }
  await checkServed();
  console.info('Delight: the served copies match the vendored package.');
}
