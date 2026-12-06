import { readFile, writeFile, lstat, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// @mr-software/whitelabel gives the public site the shared button colours and hover line.
// Public pages load no npm packages, so this tool serves exact copies of the package files
// from the original Boney release archive in vendor/whitelabel.
const recordHash = '4663c470f45efb908144c899c22c00bafa1cbbf8eef93dbc6558c19b8bc0709a';
const manifestHash = '6a8356da54cab4ef3e42b09ba626b1de67e446a4eeaf9e759c5cea52f2eaac20';
const source = 'a1e181063992108739c877d23a178d0f53ab121a';
const id = '@mr-software/whitelabel', version = '0.1.1', filename = 'mr-software-whitelabel-0.1.1.tgz';
const css = ['tokens.css', 'buttons.css', 'hints.css'];
const scripts = ['kinds.js', 'hints.js'];
export const SERVED_CSS = 'css/whitelabel.css';
export const SERVED_SCRIPTS = scripts.map(name => 'js/whitelabel/' + name);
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    for (const [relative, bytes] of servedFiles(await verifyWhitelabel())) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
  }
  await checkServed();
  console.info('Whitelabel: original published package, archive, lock and served copies verified.');
}
