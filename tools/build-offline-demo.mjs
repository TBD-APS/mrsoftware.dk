import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, serialize } from 'parse5';
import { publicDependencies } from './build-commercial.mjs';
import { offlinePilotProducts, scenarioVersion } from '../commercial/src/data/scenarios.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const buildDir = path.resolve(root, '.commercial-dist');
const source = path.resolve(root, 'commercial/offline-demo');
const output = path.resolve(process.argv[2] || path.join(root, '.local/offline-demo'));
const work = await mkdtemp(path.join(tmpdir(), 'mr-offline-'));
const tree = path.join(work, 'public');
const version = '0.2.0';

async function copy(src, dest) {
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(src, dest, { recursive: true });
}
const walk = (node, visit) => { visit(node); for (const child of node.childNodes ?? []) walk(child, visit); };
function prepareOfflinePage(html, route) {
  const page = parse(html);
  const drop = [];
  walk(page, node => {
    if (node.attrs?.some(attr => attr.name === 'data-scenario')) node.attrs.push({ name: 'inert', value: '' });
    if (node.tagName !== 'a') return;
    const href = node.attrs.find(a => a.name === 'href');
    if (!href) return;
    // Leave the example navigation intact, but never offer live or price
    // destinations in the disconnected build. Preserve every hosted URL.
    if (/^\/pricing\/?(?:[?#]|$)/.test(href.value)) {
      href.value = '/';
      node.childNodes = [{ nodeName: '#text', value: 'Offline library', parentNode: node }];
    } else if (node.parentNode?.tagName === 'footer' && /^https?:/.test(href.value)) {
      // Drop the whole link rather than leaving an empty, unlabeled anchor behind.
      drop.push(node);
    }
  });
  for (const node of drop) node.parentNode.childNodes = node.parentNode.childNodes.filter(child => child !== node);
  const result = serialize(page);
  if (!result.includes('<main')) throw Error('Expected demo shell at ' + route);
  return result;
}
const triplets = {
  'windows-x64': ['windows', 'amd64'],
  'macos-arm64': ['darwin', 'arm64'],
  'macos-x64': ['darwin', 'amd64'],
  'linux-x64': ['linux', 'amd64'],
};
const targets = process.argv[3] ? process.argv[3].split(',') : Object.keys(triplets);
if (!targets.length || new Set(targets).size !== targets.length || targets.some(target => !Object.hasOwn(triplets, target))) throw Error('Unknown or repeated build target');
const zip = (directory, target, files) => {
  if (process.platform === 'win32') {
    execFileSync('tar.exe', ['--format', 'zip', '-cf', target, ...files], { cwd: directory });
  } else {
    execFileSync(process.env.ZIP || 'zip', ['-q', '-X', target, ...files], { cwd: directory });
  }
};
const names = async dir => (await readdir(dir, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile()).map(entry => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')).sort();

try {
  await mkdir(tree, { recursive: true });
  const routes = new Set((await Promise.all(offlinePilotProducts.map(product => publicDependencies(product, buildDir)))).flat());
  for (const product of offlinePilotProducts) routes.add('/' + product + '/sw.js');
  const permitted = new Set([...offlinePilotProducts, 'assets', '_astro']);
  for (const route of [...routes].sort()) {
    if (!permitted.has(route.split('/')[1]) || route.split('/').includes('..')) throw Error('Unexpected non-scenario asset: ' + route);
    const file = route.slice(1) + (route.endsWith('/') ? 'index.html' : '');
    const src = path.join(buildDir, file), dest = path.join(tree, file);
    if (!route.endsWith('/')) { await copy(src, dest); continue; }
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, prepareOfflinePage(await readFile(src, 'utf8'), route));
  }
  await copy(path.join(source, 'index.html'), path.join(tree, 'index.html'));
  for (const name of ['pilot.css', 'pilot.mjs', 'sources.mjs', 'retrieve.mjs']) {
    await copy(path.join(source, name), path.join(tree, 'offline', name));
  }
  await copy(path.join(root, 'commercial/src/data/scenarios.mjs'), path.join(tree, 'offline/scenarios.mjs'));
  const pdfRoot = path.join(root, 'node_modules/pdfjs-dist');
  for (const name of ['build/pdf.mjs', 'build/pdf.worker.mjs', 'cmaps', 'standard_fonts', 'LICENSE']) {
    await copy(path.join(pdfRoot, name), path.join(tree, 'offline/pdf', path.basename(name)));
  }

  const metadata = { version, scenarioVersion, productIds: offlinePilotProducts, provider: 'local-extractive-v1',
    pdfjs: JSON.parse(await readFile(path.join(pdfRoot, 'package.json'), 'utf8')).version };
  await writeFile(path.join(tree, 'offline/manifest.json'), JSON.stringify(metadata, null, 2) + '\n');
  zip(tree, path.join(work, 'public.zip'), await names(tree));
  await copy(path.join(root, 'tools/offline-demo/server.go'), path.join(work, 'server.go'));
  await mkdir(output, { recursive: true });
  const go = process.env.GO || 'go';
  const goRoot = execFileSync(go, ['env', 'GOROOT'], { encoding: 'utf8' }).trim();
  const checksums = [];
  for (const target of targets) {
    const [GOOS, GOARCH] = triplets[target];
    const staging = path.join(work, target);
    await mkdir(staging);
    const executable = 'Start-MR-Offline' + (GOOS === 'windows' ? '.exe' : '');
    execFileSync(go, ['build', '-trimpath', '-buildvcs=false', '-ldflags=-s -w -buildid=', '-o', path.join(staging, executable), 'server.go'],
      { cwd: work, stdio: 'inherit', env: { ...process.env, GOOS, GOARCH, CGO_ENABLED: '0', GOTOOLCHAIN: 'local', GOPROXY: 'off', GOSUMDB: 'off' } });
    await copy(path.join(root, 'tools/offline-demo/START-HERE.txt'), path.join(staging, 'START-HERE.txt'));
    await copy(path.join(pdfRoot, 'LICENSE'), path.join(staging, 'PDFJS-LICENSE.txt'));
    await copy(path.join(goRoot, 'LICENSE'), path.join(staging, 'GO-LICENSE.txt'));
    const filename = 'mr-offline-' + version + '-' + target + '.zip';
    const targetPath = path.join(output, filename);
    await rm(targetPath, { force: true });
    zip(staging, targetPath, await names(staging));
    checksums.push(createHash('sha256').update(await readFile(targetPath)).digest('hex') + '  ' + filename);
  }
  await writeFile(path.join(output, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
  await writeFile(path.join(output, 'manifest.json'), JSON.stringify({ ...metadata, targets }, null, 2) + '\n');
  console.log('Offline bundles written to ' + output);
} finally {
  await rm(work, { recursive: true, force: true });
}
