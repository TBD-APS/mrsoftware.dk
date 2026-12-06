import { readFile, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const recordHash = 'eb0bf691975348100029e53b5bc9c561f055dea616a613cac1b73378ececdb4d';
const manifestHash = '6a8356da54cab4ef3e42b09ba626b1de67e446a4eeaf9e759c5cea52f2eaac20';
const source = 'a1e181063992108739c877d23a178d0f53ab121a';
const id = '@mr-software/feature-flags', filename = 'mr-software-feature-flags-0.3.0.tgz';
const fail = message => { throw new Error('Authy standard: ' + message); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export async function verifyAuthyStandard(root = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const read = async relative => {
    const path = resolve(root, relative), stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('expected an original regular file: ' + relative);
    return readFile(path);
  };
  const recordBytes = await read('vendor/authy-standard/provenance.json');
  if (hash(recordBytes) !== recordHash) fail('original published selection changed');
  const record = JSON.parse(recordBytes), bytes = await read('vendor/authy-standard/manifest.json');
  if (hash(bytes) !== manifestHash) fail('complete original producer manifest changed');
  const manifest = JSON.parse(bytes);
  if (manifest.source.repository !== 'https://github.com/TBD-APS/boney' || manifest.source.commit !== source ||
      manifest.source.releaseEligible !== true || manifest.source.dirty !== false) fail('unqualified producer');
  const selected = manifest.artifacts.find(item => item.id === id && item.version === '0.3.0');
  if (!selected || JSON.stringify(selected) !== JSON.stringify(record.selection) || selected.file !== 'npm/' + filename) fail('original package selection differs');
  const archive = await read('vendor/authy-standard/' + filename);
  const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64');
  if (integrity !== selected.integrity) fail('original archive differs');
  const specifier = 'file:vendor/authy-standard/' + filename;
  const project = JSON.parse(await read('package.json')), lock = JSON.parse(await read('package-lock.json'));
  const consumer = lock.packages?.['node_modules/' + id];
  if (project.dependencies?.[id] !== specifier || lock.packages?.['']?.dependencies?.[id] !== specifier ||
      consumer?.version !== '0.3.0' || consumer.resolved !== specifier || consumer.integrity !== integrity) fail('runtime reference or immutable lock differs');
  return true;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await verifyAuthyStandard();
  console.info('Authy standard: original published SDK, complete batch, archive and actual runtime lock verified.');
}
