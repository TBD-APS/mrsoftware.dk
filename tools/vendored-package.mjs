import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';

// The public site loads no npm packages, so it serves copies of files from a vendored Boney archive.
// This reads them from the archive that boney-packages.json lists, after checking its hash.
export async function vendoredPackage(id, root) {
  const { artifacts } = JSON.parse(await readFile(resolve(root, 'boney-packages.json')));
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
