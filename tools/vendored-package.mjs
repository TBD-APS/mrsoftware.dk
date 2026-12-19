import { readdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { resolve, sep } from 'node:path';

// Packages the site may pin from a reviewed Boney commit before Boney publishes them.
const unpublishedBoney = new Set(['@mr-software/delight', '@mr-software/webmcp']);

// Website-specific pins. Standalone copy commands also need to reject a stale lock
// or a different dependency, even if nobody ran the commercial build first.
async function websitePackages(root) {
  const json = async file => JSON.parse(await readFile(resolve(root, file), 'utf8'));
  const [register, pkg, lock] = await Promise.all(['boney-packages.json', 'package.json', 'package-lock.json'].map(json));
  if (register.schemaVersion !== 1 || !register.locks.includes('package-lock.json')) throw Error('Expected the website npm register');
  if (!lock.packages?.['']) throw Error('package-lock.json: missing packages section, expected an npm v2 or v3 lockfile');
  for (const { id, file, version, integrity, source, unpublished } of register.artifacts) {
    const pin = 'file:' + file;
    const section = pkg.dependencies?.[id] ? 'dependencies' : 'devDependencies';
    const entry = lock.packages['node_modules/' + id];
    if (pkg[section]?.[id] !== pin || lock.packages[''][section]?.[id] !== pin ||
        entry?.resolved !== pin || entry.version !== version || entry.integrity !== integrity)
      throw Error(id + ': website dependency or lock differs from boney-packages.json');
    if (source?.repository !== 'https://github.com/TBD-APS/boney' || source.dirty !== false ||
        !/^[a-f0-9]{40}$/.test(source.commit) || !/^[a-f0-9]{64}$/.test(source.treeSha256) ||
        !(source.releaseEligible === true || (unpublishedBoney.has(id) && unpublished === true)))
      throw Error(id + ': invalid Boney source');
  }
  return register.artifacts;
}

export async function verifyWebsitePackages(root) {
  const artifacts = await websitePackages(root);
  const listed = new Set(artifacts.map(item => item.file));
  for (const path of await readdir(resolve(root, 'vendor'), { recursive: true })) {
    const file = 'vendor/' + path.split(sep).join('/');
    if (/\.tgz$/i.test(file) && !listed.has(file)) throw Error(file + ' is not listed in boney-packages.json');
  }
  // Keep the shared Platformy verifier intact for archive hashes and transitive dependencies.
  execFileSync(process.execPath, ['tools/verify-boney-packages.mjs'], { cwd: root, stdio: 'inherit' });
}

// The public site loads no npm packages, so it serves copies of files from a vendored Boney archive.
// This reads them from the archive that boney-packages.json lists, after checking its hash.
export async function vendoredPackage(id, root) {
  const artifacts = await websitePackages(root);
  const item = artifacts.find(artifact => artifact.id === id);
  if (!item) throw new Error(`${id} is not listed in boney-packages.json`);
  const archive = await readFile(resolve(root, item.file));
  if ('sha512-' + createHash('sha512').update(archive).digest('base64') !== item.integrity) throw new Error(`${item.file} differs from boney-packages.json`);
  const files = unpack(archive);
  const { name, version } = JSON.parse(files.get('package.json') ?? '{}');
  if (name !== id || version !== item.version) throw new Error(`${item.file} holds another package`);
  return { version, files };
}

// Reads the regular files of an npm tarball (ustar), keyed by their path inside `package/`.
function unpack(archive) {
  const tar = gunzipSync(archive), files = new Map();
  for (let offset = 0; offset + 512 <= tar.length;) {
    const block = tar.subarray(offset, offset + 512);
    if (block.every(byte => byte === 0)) break;
    const text = (start, end) => block.subarray(start, end).toString('utf8').replace(/\0.*$/s, '');
    const prefix = text(345, 500), name = (prefix ? prefix + '/' : '') + text(0, 100);
    const size = Number.parseInt(text(124, 136).trim() || '0', 8), type = text(156, 157) || '0';
    if (!Number.isSafeInteger(size)) throw new Error('unreadable archive entry: ' + name);
    const body = tar.subarray(offset + 512, offset + 512 + size);
    if (type === '0' && name.startsWith('package/')) files.set(name.slice('package/'.length), Buffer.from(body));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
