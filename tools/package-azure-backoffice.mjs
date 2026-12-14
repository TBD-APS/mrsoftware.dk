import { build } from 'astro';
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadAzureBackofficeShell, shellAssets } from './azure-backoffice-origin.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function packageAzureBackoffice(output) {
  const outDir = resolve(output);
  // Never run Astro's output cleanup against a directory that already exists.
  await mkdir(outDir);
  await build({
    root: join(root, 'commercial/azure-backoffice'), configFile: false, site: 'https://backoffice.mrsoftware.dk',
    srcDir: './', publicDir: './no-public-assets', outDir, output: 'static',
    trailingSlash: 'always', build: { format: 'directory' },
  });
  const assets = [...shellAssets, ...['fragment-mono', 'geist', 'newsreader'].map(name => 'assets/fonts/' + name + '-OFL.txt')];
  for (const file of assets) {
    const source = file.startsWith('assets/brand/') ? file.replace('assets/brand/', 'assets/images/brand/') : file;
    const target = join(outDir, file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(root, source), target);
  }
  // The same loader used in the runtime must accept the completed bundle.
  await loadAzureBackofficeShell(outDir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) throw new Error('Pass the new output directory for the private shell bundle.');
  await packageAzureBackoffice(process.argv[2]);
}
