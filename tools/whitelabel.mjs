import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vendoredPackage } from './vendored-package.mjs';

// @mr-software/whitelabel gives the public site the shared button colours and hover line.
// Public pages load no npm packages, so this tool serves exact copies of the package files
// from the Boney release archive that boney-packages.json lists.
const id = '@mr-software/whitelabel';
const css = ['tokens.css', 'buttons.css', 'hints.css'];
const scripts = ['kinds.js', 'hints.js'];
export const SERVED_CSS = 'css/whitelabel.css';
export const SERVED_SCRIPTS = scripts.map(name => 'js/whitelabel/' + name);
export const FIRST_PAINT_START = '/* whitelabel-first-paint:start */';
export const FIRST_PAINT_END = '/* whitelabel-first-paint:end */';
const siteStylesheet = 'css/site.css';
const header = version => `/* Served copy of ${id} ${version}: ${css.join(', ')}, from vendor/whitelabel.
   Written by \`node tools/whitelabel.mjs --write\`. tests/whitelabel.test.mjs keeps it equal to the
   verified release archive, so do not edit it here. The site's own colours are in css/site.css. */
`;

const fail = message => { throw new Error('Whitelabel: ' + message); };
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The exact bytes each served file must hold, made from the verified archive.
export function servedFiles({ version, files }) {
  const part = name => files.get('src/' + name) ?? fail('archive has no src/' + name);
  const served = new Map([[SERVED_CSS, Buffer.concat([Buffer.from(header(version)), ...css.map(part)])]]);
  for (const name of scripts) served.set('js/whitelabel/' + name, part(name));
  return served;
}

export async function checkServed(root = defaultRoot) {
  const served = servedFiles(await vendoredPackage(id, root));
  for (const [relative, expected] of served) {
    const actual = await readFile(resolve(root, relative)).catch(() => null);
    if (!actual?.equals(expected)) fail(relative + ' differs from the verified package. Run `node tools/whitelabel.mjs --write`.');
  }
  return served;
}

// Ink at rest has to be in the first stylesheet. Importing the whole package
// waits for a second response and drops the Workslip mobile score under 90.
// Purple, dark, hover and the hint are not needed for that first paint.
export function criticalCss(served) {
  const text = served.toString();
  const whiteStart = text.indexOf('/* The three ready looks');
  const purple = text.indexOf(':root[data-mr-theme="purple"]');
  const shared = text.indexOf('/* Shared roles');
  const hover = text.indexOf('/* ---------- Hover and keyboard focus');
  if (whiteStart < 0 || purple < whiteStart || shared < purple || hover < shared) fail('first-paint markers moved in the package CSS');
  return (text.slice(whiteStart, purple) + text.slice(shared, hover)).trim() + '\n';
}

export function withFirstPaint(siteCss, slice) {
  // The end marker's own newline stays in place, so writing twice changes nothing.
  const block = `${FIRST_PAINT_START}\n${slice}${FIRST_PAINT_END}`;
  const start = siteCss.indexOf(FIRST_PAINT_START);
  const end = siteCss.indexOf(FIRST_PAINT_END);
  if (start !== -1 && end > start) return siteCss.slice(0, start) + block + siteCss.slice(end + FIRST_PAINT_END.length);
  const imported = '@import url("/css/whitelabel.css");\n';
  if (!siteCss.includes(imported)) fail('site.css has no first-paint region. Run `node tools/whitelabel.mjs --write`.');
  return siteCss.replace(imported, block + '\n');
}

export async function checkFirstPaint(root = defaultRoot) {
  const served = await readFile(resolve(root, SERVED_CSS));
  const siteCss = (await readFile(resolve(root, siteStylesheet))).toString();
  if (siteCss.includes('@import url("/css/whitelabel.css")')) fail('site.css imports the package sheet; that second response holds the hero');
  const start = siteCss.indexOf(FIRST_PAINT_START);
  const end = siteCss.indexOf(FIRST_PAINT_END);
  if (start < 0 || end < start) fail('site.css is missing the first-paint slice. Run `node tools/whitelabel.mjs --write`.');
  const region = siteCss.slice(start + FIRST_PAINT_START.length, end).replace(/^\n/, '').replace(/\n$/, '') + '\n';
  if (region !== criticalCss(served)) fail('site.css first-paint slice differs from css/whitelabel.css. Run `node tools/whitelabel.mjs --write`.');
  if (!siteCss.includes(':root:root[data-mr-theme="white"]')) fail('brand paint must outrank the package sheet that loads after the page');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    const served = servedFiles(await vendoredPackage(id, defaultRoot));
    for (const [relative, bytes] of served) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
    const sitePath = resolve(defaultRoot, siteStylesheet);
    await writeFile(sitePath, withFirstPaint((await readFile(sitePath)).toString(), criticalCss(served.get(SERVED_CSS))));
  }
  await checkServed();
  await checkFirstPaint();
  console.info('Whitelabel: the served copies match the vendored package.');
}
