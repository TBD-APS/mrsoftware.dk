import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalizeErrorSnapshot } from '../dashboard/error-snapshot.mjs';
import { checkDelivery } from '../dashboard/delivery-model.js';
import { checkSnapshot, MAX_JSON } from '../dashboard/private-files.mjs';

export async function readDelivery(directory) {
  let text;
  try { text = await readFile(join(directory, 'delivery.json'), 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  try { return checkDelivery(JSON.parse(text)); }
  catch { throw new Error('Invalid delivery snapshot'); }
}

const CHUNK_SIZE = 45000;
const MAX_ARCHIVE = CHUNK_SIZE * 4;
const sha256 = value => createHash('sha256').update(value).digest('hex');

// Only these fixed configuration errors may be printed by the CLI.
export class SnapshotConfigurationError extends Error {}

export async function readErrorSnapshot(directory) {
  let snapshot;
  try { snapshot = JSON.parse(await readFile(join(directory, 'errors.json'), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    // An unreadable file (EACCES, EPERM, ...) is a local problem, not a denied source: fail the
    // pack instead of publishing a snapshot that claims the providers refused access.
    if (!(error instanceof SyntaxError)) throw error;
  }
  return normalizeErrorSnapshot(snapshot) ?? { version: 1, kind: 'reviewed', linear: { state: 'incomplete' }, azure: { state: 'incomplete' } };
}

export function snapshotInput(env = process.env) {
  const parts = [1, 2, 3, 4].map(n => env[`MR_SOFTWARE_DASHBOARD_SNAPSHOT_${n}`] || '');
  const digest = env.MR_SOFTWARE_DASHBOARD_SHA256;
  const missing = [];
  if (!parts[0]) missing.push('secret MR_SOFTWARE_DASHBOARD_SNAPSHOT_1');
  if (!digest) missing.push('variable MR_SOFTWARE_DASHBOARD_SHA256');
  if (missing.length) {
    throw new SnapshotConfigurationError(`Missing mrsoftware-production ${missing.join(' and ')}. Configure the already-reviewed private snapshot using README.md; unused trailing parts may stay absent.`);
  }
  if (!/^[a-f0-9]{64}$/.test(digest)) {
    throw new SnapshotConfigurationError('mrsoftware-production variable MR_SOFTWARE_DASHBOARD_SHA256 must contain the approved 64-character lowercase SHA-256 digest.');
  }
  if (parts.some((part, index) => typeof part !== 'string' || part.length > CHUNK_SIZE || (part && parts.slice(0, index).some(value => !value)))) {
    throw new SnapshotConfigurationError('mrsoftware-production snapshot secrets must be contiguous from MR_SOFTWARE_DASHBOARD_SNAPSHOT_1 and contain at most 45,000 characters each. Restore the reviewed parts using README.md.');
  }
  return { archive: parts.join(''), digest };
}

export async function unpackSnapshot({ archive, digest, parent = tmpdir() } = {}) {
  let snapshot;
  let errors;
  try {
    if (typeof archive !== 'string' || !archive.length || archive.length > MAX_ARCHIVE || !/^[a-f0-9]{64}$/.test(digest ?? '')) throw Error();
    const bytes = Buffer.from(archive, 'base64');
    if (bytes.toString('base64') !== archive) throw Error();
    const json = gunzipSync(bytes, { maxOutputLength: MAX_JSON });
    if (sha256(json) !== digest) throw Error();
    snapshot = JSON.parse(json);
    if (!snapshot.data?.snapshotAt || !Array.isArray(snapshot.data.projects) || !snapshot.data.projects.length || !Array.isArray(snapshot.graphs?.repositories) || !snapshot.graphs.repositories.length) throw Error();
    errors = normalizeErrorSnapshot(snapshot.errors);
    if (snapshot.delivery !== undefined) checkDelivery(snapshot.delivery);
  } catch { throw Error('Private dashboard snapshot is absent, invalid, oversized or does not match its approved SHA-256'); }
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(join(parent, 'mrsoftware-dashboard-'));
  try {
    await writeFile(join(directory, 'data.json'), JSON.stringify(snapshot.data), { mode: 0o600, flag: 'wx' });
    await writeFile(join(directory, 'graphs.json'), JSON.stringify(snapshot.graphs), { mode: 0o600, flag: 'wx' });
    if (errors) await writeFile(join(directory, 'errors.json'), JSON.stringify(errors), { mode: 0o600, flag: 'wx' });
    if (snapshot.delivery) await writeFile(join(directory, 'delivery.json'), JSON.stringify(snapshot.delivery), { mode: 0o600, flag: 'wx' });
    return directory;
  } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
}

async function snapshotText(source) {
  const snapshot = { data: JSON.parse(await readFile(join(source, 'data.json'), 'utf8')), graphs: JSON.parse(await readFile(join(source, 'graphs.json'), 'utf8')) };
  const errors = await readErrorSnapshot(source);
  if (errors) snapshot.errors = errors;
  const delivery = await readDelivery(source);
  if (delivery) snapshot.delivery = delivery;
  return JSON.stringify(snapshot);
}

function outsideRepository(output) {
  const target = relative(resolve(dirname(fileURLToPath(import.meta.url)), '..'), resolve(output));
  if (!target || (!target.startsWith('..' + '/') && !isAbsolute(target))) throw Error('Archive output must be outside the public repository');
}

async function main() {
  const [operation, source, output] = process.argv.slice(2);
  if (operation === 'bundle' && source && output) {
    outsideRepository(output);
    const json = await snapshotText(source);
    checkSnapshot(JSON.parse(json));
    if (Buffer.byteLength(json) > MAX_JSON) throw Error('The snapshot is larger than the dashboard reads');
    await writeFile(output, json, { mode: 0o600, flag: 'wx' });
    console.log(`Private snapshot written. SHA-256: ${sha256(json)}`);
  } else if (operation === 'pack' && source && output) {
    outsideRepository(output);
    const json = await snapshotText(source);
    const archive = gzipSync(json).toString('base64');
    const digest = sha256(json);
    const check = await unpackSnapshot({ archive, digest });
    await rm(check, { recursive: true, force: true });
    await mkdir(output, { mode: 0o700 });
    const chunks = Math.ceil(archive.length / CHUNK_SIZE);
    for (let i = 0; i < chunks; i++) await writeFile(join(output, `part-${i + 1}`), archive.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE), { mode: 0o600, flag: 'wx' });
    await writeFile(join(output, 'sha256'), digest, { mode: 0o600, flag: 'wx' });
    console.log(`Private archive written in ${chunks} parts. Approved SHA-256: ${digest}`);
  } else if (operation === 'unpack' && process.env.GITHUB_ENV) {
    const directory = await unpackSnapshot({ ...snapshotInput(), parent: process.env.RUNNER_TEMP });
    await appendFile(process.env.GITHUB_ENV, `DASHBOARD_SNAPSHOT_DIR=${directory}\n`);
    console.log('Prepared the approved private snapshot in runner temporary storage');
  } else { throw Error('Use bundle SOURCE_DIRECTORY NEW_FILE, pack SOURCE_DIRECTORY NEW_ARCHIVE_DIRECTORY, or unpack inside the release Action'); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error instanceof SnapshotConfigurationError ? error.message : 'Private snapshot preparation failed; no snapshot content was logged'); process.exitCode = 1; });
}
