import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkServed, SERVED_CSS, SERVED_MOTION, SERVED_SCRIPT } from '../tools/delight.mjs';
import { publicSources } from '../tools/build-locales.mjs';

const root = new URL('../', import.meta.url);
const text = relative => readFile(new URL(relative, root), 'utf8');

test('the site serves exact copies of the vendored delight package', async () => {
  const served = await checkServed();
  assert.deepEqual([...served.keys()], [SERVED_CSS, SERVED_SCRIPT, SERVED_MOTION]);
  assert.match(served.get(SERVED_CSS).toString(), /data-mr-delight~="spotlight"/);
  assert.match(served.get(SERVED_SCRIPT).toString(), /export function installDelight/);
  // A new file that index.js imports must be served too, or the whole module fails to load.
  const imports = [...served.keys()].filter(file => file.endsWith('.js')).flatMap(file =>
    [...served.get(file).toString().matchAll(/\bfrom '\.\/([^']+)'/g)].map(match => 'js/delight/' + match[1]));
  for (const file of imports) assert.ok(served.has(file), file);
});

for (const corruption of ['archive', 'register', 'served', 'served motion', 'dependency', 'source']) {
  test('rejects a changed package or served copy: ' + corruption, async t => {
    const copy = await mkdtemp(join(tmpdir(), 'website-delight-')); t.after(() => rm(copy, { recursive: true, force: true }));
    await cp(new URL('vendor/delight/', root), join(copy, 'vendor/delight'), { recursive: true });
    for (const file of ['boney-packages.json', 'package.json', 'package-lock.json', SERVED_CSS, SERVED_SCRIPT, SERVED_MOTION]) {
      await mkdir(join(copy, file, '..'), { recursive: true });
      await cp(new URL(file, root), join(copy, file));
    }
    await checkServed(copy);
    const path = join(copy, 'boney-packages.json'), register = JSON.parse(await readFile(path));
    const item = register.artifacts.find(artifact => artifact.id === '@mr-software/delight');
    if (corruption === 'archive') await writeFile(join(copy, item.file), 'another build of the same version');
    if (corruption === 'dependency') {
      const pkg = JSON.parse(await text('package.json'));
      pkg.dependencies[item.id] = item.version;
      await writeFile(join(copy, 'package.json'), JSON.stringify(pkg));
    }
    if (corruption === 'source') {
      item.source.dirty = true;
      await writeFile(path, JSON.stringify(register));
    }
    if (corruption === 'register') { item.version = '9.9.9'; await writeFile(path, JSON.stringify(register)); }
    if (corruption === 'served') await writeFile(join(copy, SERVED_SCRIPT), 'export function installDelight() {}\n');
    if (corruption === 'served motion') await writeFile(join(copy, SERVED_MOTION), 'export function installMotion() {}\n');
    await assert.rejects(checkServed(copy));
  });
}

test('writing the served copies twice changes nothing', async () => {
  const served = await checkServed();
  assert.equal(served.get(SERVED_CSS).toString(), await text(SERVED_CSS));
  assert.equal(served.get(SERVED_SCRIPT).toString(), await text(SERVED_SCRIPT));
  assert.equal(served.get(SERVED_MOTION).toString(), await text(SERVED_MOTION));
});

test('the light follows the mouse on the product cards that open a page, and only on those', async () => {
  for (const page of ['index.html', 'da/index.html']) {
    const html = await text(page);
    const links = html.match(/<div class="featured-product-links">[\s\S]*?<\/div>/)?.[0] ?? '';
    assert.equal([...links.matchAll(/<a [^>]*href="[^"]+"[^>]*data-mr-delight="spotlight"/g)].length, 4, page);
    assert.equal([...html.matchAll(/data-mr-delight="spotlight"/g)].length, 4, page);
    assert.equal([...html.matchAll(/<li class="featured-product-card">/g)].length, 4, page);
  }
});

test('every image that installs the packages copies each vendored archive first', async () => {
  const { dependencies, devDependencies } = JSON.parse(await text('package.json'));
  const folders = new Set(Object.values({ ...dependencies, ...devDependencies })
    .filter(value => value.startsWith('file:vendor/')).map(value => value.slice('file:'.length).replace(/[^/]+$/, '')));
  assert.ok(folders.has('vendor/delight/'));
  for (const file of ['Dockerfile.azure-platform-cms', 'Dockerfile.azure-platform-cms-room', 'Dockerfile.azure-backoffice', 'Dockerfile.azure-dashboard']) {
    const before = (await text(file)).split('RUN npm ci')[0];
    for (const folder of folders) assert.ok(before.includes(`COPY ${folder}*.tgz ${folder}\n`) || before.includes('COPY vendor/ vendor/\n'), `${file} copies ${folder}`);
  }
});

test('the mini demo marks its progress steps for the current-step nudge', async () => {
  for (const page of ['demo/index.html', 'da/demo/index.html']) {
    const html = await text(page);
    assert.equal([...html.matchAll(/<li data-mini-progress="[12]" data-mr-delight="step">/g)].length, 2, page);
  }
  const site = await text('js/mini-demo.js');
  assert.match(site, /item\.setAttribute\('aria-current', 'step'\)/);
  assert.match(site, /item\.removeAttribute\('aria-current'\)/);
});

test('site.js installs delight and leaves opted-in buttons to the shared press', async () => {
  const site = await text('js/site.js');
  assert.match(site, /window\.addEventListener\('load', function \(\) \{[\s\S]*?href = '\/css\/whitelabel\.css'[\s\S]*?href = '\/css\/delight\.css'/);
  assert.match(site, /import\('\/js\/delight\/index\.js'\)\.then\(function \(delight\) \{ delight\.installDelight\(\); \}, function \(\) \{\}\);/);
  // The site's old touch look stays for every other button, but never stacks on delight's press.
  assert.match(site, /button\.closest\('\[data-mr-delight~="press"\]'\)/);
  assert.doesNotMatch(site, /data-mr-delight~="confirm"/);
});

test('button feedback replaces the older motion instead of stacking on it', async () => {
  for (const page of ['contact/index.html', 'da/contact/index.html']) {
    const html = await text(page);
    assert.match(html, /<button[^>]*type="submit"[^>]*data-mr-delight="press"/, page);
    assert.match(html, /id="book-demo-result"[^>]*data-mr-delight="confirm"/, page);
  }
  for (const page of ['demo/index.html', 'da/demo/index.html']) {
    const html = await text(page);
    assert.match(html, /<button[^>]*data-mr-delight="press"[^>]*data-mini-next>/);
  }
  const book = await text('js/book-demo.js');
  assert.match(book, /import \{ confirm \} from '\/js\/delight\/index\.js';/);
  assert.match(book, /result\.dataset\.feedback = 'confirmed';\s*confirm\(result\);/);
  const css = await text('css/site.css');
  assert.match(css, /\[data-feedback="confirmed"\]:not\(\[data-mr-delight~="confirm"\]\)/);
});

test('every public page can load the shared motion, and standalone reports stay untouched', async () => {
  const pages = await publicSources(new URL('.', root).pathname);
  const danish = (await publicSources(new URL('da/', root).pathname)).map(file => 'da/' + file);
  assert.ok(pages.length > 20 && danish.length > 20);
  for (const page of [...pages, ...danish]) {
    const html = await text(page);
    if (!html.includes('href="/css/site.css"')) continue;
    assert.match(html, /<script[^>]*src="\/js\/site\.js"[^>]*>/, `${page}: shared site script`);
  }
});
