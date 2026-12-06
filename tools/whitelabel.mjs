import { readFile, writeFile, lstat, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// @mr-software/whitelabel gives the public site the shared button colours and hover line.
// Public pages load no npm packages, so this tool serves exact copies of the package files
// from the original Boney release archive in vendor/whitelabel.
const recordHash = '048d3c6a1fbd15f81ac289ce2bd3a7c1d7842a7f532c8b681be5145a7edf4ac3';
const manifestHash = 'bf449018f51d08bd0f0f48790998ce6f1a712490452a66309947a8aede05dfd3';
const source = '8d9bad2d6f7d1eb30e0ddb393f752362453994d9';
const id = '@mr-software/whitelabel', version = '0.2.0', filename = 'mr-software-whitelabel-0.2.0.tgz';
const css = ['tokens.css', 'buttons.css', 'hints.css'];
const scripts = ['kinds.js', 'hints.js'];
export const SERVED_CSS = 'css/whitelabel.css';
export const SERVED_SCRIPTS = scripts.map(name => 'js/whitelabel/' + name);
export const FIRST_PAINT_START = '/* whitelabel-first-paint:start */';
export const FIRST_PAINT_END = '/* whitelabel-first-paint:end */';
const siteStylesheet = 'css/site.css';
const header = `/* Served copy of ${id} ${version}: ${css.join(', ')}, from vendor/whitelabel.
   Written by \`node tools/whitelabel.mjs --write\`. tests/whitelabel.test.mjs keeps it equal to the
   verified release archive, so do not edit it here. The site's own colours are in css/site.css. */
`;

const fail = message => { throw new Error('Whitelabel: ' + message); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Reads the regular files of an npm tarball (ustar), keyed by their path inside `package/`.
function unpack(archive) {
  const tar = gunzipSync(archive), files = new Map();
  for (let offset = 0; offset + 512 <= tar.length;) {
    const block = tar.subarray(offset, offset + 512);
    if (block.every(byte => byte === 0)) break;
    const text = (start, end) => block.subarray(start, end).toString('utf8').replace(/\0.*$/s, '');
    const prefix = text(345, 500), name = (prefix ? prefix + '/' : '') + text(0, 100);
    const size = Number.parseInt(text(124, 136).trim() || '0', 8), type = text(156, 157) || '0';
    if (!Number.isSafeInteger(size)) fail('unreadable archive entry: ' + name);
    const body = tar.subarray(offset + 512, offset + 512 + size);
    if (type === '0' && name.startsWith('package/')) files.set(name.slice('package/'.length), Buffer.from(body));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

export async function verifyWhitelabel(root = defaultRoot) {
  const read = async relative => {
    const path = resolve(root, relative), stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('expected an original regular file: ' + relative);
    return readFile(path);
  };
  const recordBytes = await read('vendor/whitelabel/provenance.json');
  if (hash(recordBytes) !== recordHash) fail('original published selection changed');
  const record = JSON.parse(recordBytes), bytes = await read('vendor/whitelabel/manifest.json');
  if (hash(bytes) !== manifestHash || record.manifestSha256 !== manifestHash) fail('complete original producer manifest changed');
  const manifest = JSON.parse(bytes);
  if (manifest.source.repository !== 'https://github.com/TBD-APS/boney' || manifest.source.commit !== source ||
      record.source !== source || manifest.source.releaseEligible !== true || manifest.source.dirty !== false) fail('unqualified producer');
  const selected = manifest.artifacts.find(item => item.id === id && item.version === version);
  if (!selected || JSON.stringify(selected) !== JSON.stringify(record.selection) || selected.file !== 'npm/' + filename) fail('original package selection differs');
  const archive = await read('vendor/whitelabel/' + filename);
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64');
  if (integrity !== selected.integrity) fail('original archive differs');
  const specifier = 'file:vendor/whitelabel/' + filename;
  const project = JSON.parse(await read('package.json')), lock = JSON.parse(await read('package-lock.json'));
  const consumer = lock.packages?.['node_modules/' + id];
  if (project.dependencies?.[id] !== specifier || lock.packages?.['']?.dependencies?.[id] !== specifier ||
      consumer?.version !== version || consumer.resolved !== specifier || consumer.integrity !== integrity) fail('runtime reference or immutable lock differs');
  const files = unpack(archive);
  const pkg = JSON.parse(files.get('package.json') ?? fail('archive has no package.json'));
  if (pkg.name !== id || pkg.version !== version) fail('archive names another package');
  return files;
}

// The exact bytes each served file must hold, made from the verified archive.
export function servedFiles(files) {
  const part = name => files.get('src/' + name) ?? fail('archive has no src/' + name);
  const served = new Map([[SERVED_CSS, Buffer.concat([Buffer.from(header), ...css.map(part)])]]);
  for (const name of scripts) served.set('js/whitelabel/' + name, part(name));
  return served;
}

export async function checkServed(root = defaultRoot) {
  const served = servedFiles(await verifyWhitelabel(root));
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
    const served = servedFiles(await verifyWhitelabel());
    for (const [relative, bytes] of served) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
    const sitePath = resolve(defaultRoot, siteStylesheet);
    await writeFile(sitePath, withFirstPaint((await readFile(sitePath)).toString(), criticalCss(served.get(SERVED_CSS))));
  }
  await checkServed();
  await checkFirstPaint();
  console.info('Whitelabel: original published package, archive, lock and served copies verified.');
}
