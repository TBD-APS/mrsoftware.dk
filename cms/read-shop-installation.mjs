// Read a shop's public origin from TBD-APS/platformy installations/<key>.json.
// Prefer a local register, then a file written at image build, then GitHub.
// If none of those answer, the backoffice link stays hidden.
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { publicInstallation, roomShopInstallation } from './shop-installations.mjs';

const run = promisify(execFile);
const keyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:prod|test)$/;
const localRoots = [
  fileURLToPath(new URL('../platformy/installations/', import.meta.url)),
  fileURLToPath(new URL('../../platformy/installations/', import.meta.url)),
  fileURLToPath(new URL('../../../platformy/installations/', import.meta.url)),
];
const cache = new Map();

const parseRecord = (text, key) => {
  try {
    const record = JSON.parse(text);
    return record?.key === key ? publicInstallation(record) : null;
  } catch { return null; }
};

const readFileRecord = async (path, key) => {
  try { return parseRecord(await readFile(path, 'utf8'), key); }
  catch { return null; }
};

const readLocal = async key => {
  for (const root of localRoots) {
    const record = await readFileRecord(resolve(root, key + '.json'), key);
    if (record) return record;
  }
  return null;
};

const readBundled = async (bundle, key) =>
  bundle ? readFileRecord(resolve(bundle, 'shop-installation.json'), key) : null;

const readGithub = async (key, fetcher, gh) => {
  const path = 'repos/TBD-APS/platformy/contents/installations/' + key + '.json?ref=main';
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = {
    Accept: 'application/vnd.github.raw',
    'User-Agent': 'mrsoftware-cms',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
  };
  try {
    const response = await fetcher('https://api.github.com/' + path, {
      headers, redirect: 'error', signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const record = parseRecord(await response.text(), key);
      if (record) return record;
    }
  } catch {}
  if (!gh) return null;
  try {
    const { stdout } = await run('gh', ['api', '-H', 'Accept: application/vnd.github.raw', path], { timeout: 4000 });
    return parseRecord(stdout, key);
  } catch { return null; }
};

export async function readPlatformyInstallation(key, { fetch, gh, bundle } = {}) {
  try {
    if (!keyPattern.test(key ?? '')) return null;
    if (fetch) return await readGithub(key, fetch, false);
    const cached = !bundle && cache.get(key);
    if (cached) return cached;
    const record = await readLocal(key) ?? await readBundled(bundle, key) ?? await readGithub(key, globalThis.fetch, gh !== false);
    if (record && !bundle) cache.set(key, record);
    return record;
  } catch { return null; }
}

export async function resolveRoomShop(shop, read = readPlatformyInstallation) {
  try {
    if (!shop || roomShopInstallation(shop)) return shop;
    const record = shop.installationKey ? await read(shop.installationKey) : null;
    return publicInstallation(record) ? { ...shop, installationRecord: publicInstallation(record) } : shop;
  } catch { return shop; }
}

export async function writeBundledInstallations(bundle, keys, read = readPlatformyInstallation) {
  try {
    const records = [];
    for (const key of keys) {
      const record = publicInstallation(await read(key));
      if (record) records.push(record);
    }
    if (records.length !== 1) return null;
    await writeFile(resolve(bundle, 'shop-installation.json'), JSON.stringify(records[0]) + '\n');
    return records[0];
  } catch { return null; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === '--write') {
  try { await writeBundledInstallations(process.argv[3] ?? '.', process.argv.slice(4)); }
  catch {}
  process.exitCode = 0;
}
