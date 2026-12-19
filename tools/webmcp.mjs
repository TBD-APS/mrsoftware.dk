import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vendoredPackage } from './vendored-package.mjs';

// This site loads no npm packages at runtime, so the served copy comes from the archive that
// boney-packages.json lists. js/agent-tools.js imports it.
const id = '@mr-software/webmcp';
export const SERVED_SCRIPT = 'js/webmcp/index.js';

const fail = message => { throw new Error('WebMCP: ' + message); };
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The exact bytes the served file must hold, made from the verified archive.
export function servedFiles({ files }) {
  return new Map([[SERVED_SCRIPT, files.get('src/index.js') ?? fail('archive has no src/index.js')]]);
}

export async function checkServed(root = defaultRoot) {
  const served = servedFiles(await vendoredPackage(id, root));
  for (const [relative, expected] of served) {
    const actual = await readFile(resolve(root, relative)).catch(() => null);
    if (!actual?.equals(expected)) fail(relative + ' differs from the verified package. Run `node tools/webmcp.mjs --write`.');
  }
  return served;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    for (const [relative, bytes] of servedFiles(await vendoredPackage(id, defaultRoot))) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
  }
  await checkServed();
  console.info('WebMCP: the served copy matches the vendored package.');
}
