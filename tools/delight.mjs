import { readFile, writeFile, lstat, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// @mr-software/delight is vendored as an exact, locally built Boney artifact.
// This site loads no npm packages at runtime, so these served copies come from the
// same archive the package-lock pins. The provenance says `release: local`: do not
// treat this as a published release until the release workflow replaces it.
const provenanceHash = '462b9a6c08fd86b002b832aa9c3eb51ab2d698ccc0113adb449b011b9169a5f9';
const manifestHash = 'f1c5011bf5d022b1abd54ad9bfb6e6e8eff4aede33f99cbaa26fc541f50ca473';
const source = 'e12ffbe0e42c8611b2d821eba53371e45f415ec1';
const id = '@mr-software/delight', version = '0.1.0', filename = 'mr-software-delight-0.1.0.tgz';
export const SERVED_CSS = 'css/delight.css';
export const SERVED_SCRIPT = 'js/delight/index.js';
const header = `/* Served copy of ${id} ${version}: src/delight.css, from vendor/delight.
   Written by \`node tools/delight.mjs --write\`. tests/delight.test.mjs keeps it equal to the
   vendored archive, so do not edit it here. The site's own colours are in css/site.css. */
`;

const fail = message => { throw new Error('Delight: ' + message); };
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

export async function verifyDelight(root = defaultRoot) {
  const read = async relative => {
    const path = resolve(root, relative), stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('expected an original regular file: ' + relative);
    return readFile(path);
  };
  const recordBytes = await read('vendor/delight/provenance.json');
  if (hash(recordBytes) !== provenanceHash) fail('original local selection changed');
  const record = JSON.parse(recordBytes), bytes = await read('vendor/delight/manifest.json');
  if (hash(bytes) !== manifestHash || record.manifestSha256 !== manifestHash) fail('complete producer manifest changed');
  const manifest = JSON.parse(bytes);
  if (manifest.source.repository !== 'https://github.com/TBD-APS/boney' || manifest.source.commit !== source ||
      record.source !== source || record.repository !== manifest.source.repository ||
      manifest.source.dirty !== false || manifest.source.releaseEligible !== false || record.release !== 'local') fail('unqualified local producer');
  const body = { ...manifest };
  const declared = body.sourceManifestIntegrity;
  delete body.sourceManifestIntegrity;
  const integrity = 'sha512-' + createHash('sha512').update(JSON.stringify(body, null, 2) + '\n').digest('base64');
  if (declared !== integrity) fail('manifest integrity differs');
  const selected = manifest.artifacts.find(item => item.id === id && item.version === version);
  if (!selected || JSON.stringify(selected) !== JSON.stringify(record.selection) || selected.file !== 'npm/' + filename) fail('original package selection differs');
  const archive = await read('vendor/delight/' + filename);
  if ('sha512-' + createHash('sha512').update(archive).digest('base64') !== selected.integrity) fail('original archive differs');
  const specifier = 'file:vendor/delight/' + filename;
  const project = JSON.parse(await read('package.json')), lock = JSON.parse(await read('package-lock.json'));
  const consumer = lock.packages?.['node_modules/' + id];
  if (project.dependencies?.[id] !== specifier || lock.packages?.['']?.dependencies?.[id] !== specifier ||
      consumer?.version !== version || consumer.resolved !== specifier || consumer.integrity !== selected.integrity) fail('runtime reference or immutable lock differs');
  const files = unpack(archive);
  const pkg = JSON.parse(files.get('package.json') ?? fail('archive has no package.json'));
  if (pkg.name !== id || pkg.version !== version) fail('archive names another package');
  return files;
}

// The exact bytes each served file must hold, made from the verified archive.
export function servedFiles(files) {
  const part = name => files.get('src/' + name) ?? fail('archive has no src/' + name);
  return new Map([
    [SERVED_CSS, Buffer.concat([Buffer.from(header), part('delight.css')])],
    [SERVED_SCRIPT, part('index.js')],
  ]);
}

export async function checkServed(root = defaultRoot) {
  const served = servedFiles(await verifyDelight(root));
  for (const [relative, expected] of served) {
    const actual = await readFile(resolve(root, relative)).catch(() => null);
    if (!actual?.equals(expected)) fail(relative + ' differs from the verified package. Run `node tools/delight.mjs --write`.');
  }
  return served;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    const served = servedFiles(await verifyDelight());
    for (const [relative, bytes] of served) {
      await mkdir(dirname(resolve(defaultRoot, relative)), { recursive: true });
      await writeFile(resolve(defaultRoot, relative), bytes);
    }
  }
  await checkServed();
  console.info('Delight: original local package, archive, lock and served copies verified.');
}
