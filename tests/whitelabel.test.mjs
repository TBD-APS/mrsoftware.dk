import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkFirstPaint, checkServed, criticalCss, withFirstPaint, SERVED_CSS, SERVED_SCRIPTS } from '../tools/whitelabel.mjs';
import { publicSources } from '../tools/build-locales.mjs';

const root = new URL('../', import.meta.url);
const text = relative => readFile(new URL(relative, root), 'utf8');

test('the site serves exact copies of the original published whitelabel package', async () => {
  const served = await checkServed();
  assert.deepEqual([...served.keys()], [SERVED_CSS, ...SERVED_SCRIPTS]);
  assert.match(served.get(SERVED_CSS).toString(), /:root\[data-mr-buttons="kinds"\]/);
  assert.match(served.get('js/whitelabel/hints.js').toString(), /export function installButtonHints/);
});

for (const corruption of ['archive', 'symlink', 'manifest', 'publication', 'reference', 'lock', 'served']) {
  test('rejects a changed package or served copy: ' + corruption, async t => {
    const copy = await mkdtemp(join(tmpdir(), 'website-whitelabel-')); t.after(() => rm(copy, { recursive: true, force: true }));
    await cp(new URL('vendor/whitelabel/', root), join(copy, 'vendor/whitelabel'), { recursive: true });
    for (const file of ['package.json', 'package-lock.json', SERVED_CSS, ...SERVED_SCRIPTS]) {
      await mkdir(join(copy, file, '..'), { recursive: true });
      await cp(new URL(file, root), join(copy, file));
    }
    await checkServed(copy);
    const archive = join(copy, 'vendor/whitelabel/mr-software-whitelabel-0.2.0.tgz');
    if (corruption === 'archive') await writeFile(archive, 'another build of the same version');
    if (corruption === 'symlink') { await rm(archive); await symlink(join(copy, 'package.json'), archive); }
    if (corruption === 'manifest') await writeFile(join(copy, 'vendor/whitelabel/manifest.json'), '{}');
    if (corruption === 'publication') await writeFile(join(copy, 'vendor/whitelabel/provenance.json'), '{}');
    if (corruption === 'reference') {
      const path = join(copy, 'package.json'), value = JSON.parse(await readFile(path));
      value.dependencies['@mr-software/whitelabel'] = '0.1.1'; await writeFile(path, JSON.stringify(value));
    }
    if (corruption === 'lock') {
      const path = join(copy, 'package-lock.json'), value = JSON.parse(await readFile(path));
      value.packages['node_modules/@mr-software/whitelabel'].integrity = 'rewritten'; await writeFile(path, JSON.stringify(value));
    }
    if (corruption === 'served') await writeFile(join(copy, SERVED_CSS), (await readFile(join(copy, SERVED_CSS), 'utf8')).replace('#dc2626', '#000000'));
    await assert.rejects(checkServed(copy));
  });
}

test('site.css paints the first-paint slice in brand colours and does not wait for the package sheet', async () => {
  await checkFirstPaint();
  const site = await text('css/site.css');
  assert.match(site, /@import url\("\/css\/brand-tokens\.css"\);\s*\/\* whitelabel-first-paint:start \*\//);
  assert.doesNotMatch(site, /@import url\("\/css\/whitelabel\.css"\)/);
  const slice = site.match(/\/\* whitelabel-first-paint:start \*\/\n([\s\S]*?)\n\/\* whitelabel-first-paint:end \*\//)?.[1] ?? '';
  assert.ok(Buffer.byteLength(slice) < 6000, 'the first-paint slice grew enough to miss the mobile Lighthouse budget');
  assert.doesNotMatch(slice, /data-mr-theme="(?:purple|dark)"|\.mr-hint/);
  const paint = site.match(/:root:root\[data-mr-theme="white"\] \{([^}]*)\}/)?.[1];
  assert.ok(paint, 'site.css paints the white look');
  for (const line of paint.split(';').map(item => item.trim()).filter(Boolean)) {
    assert.match(line, /^--mr-[a-z-]+: var\(--[a-z-]+\)$/, `Paint only with brand tokens: ${line}`);
  }
  assert.match(paint, /--mr-ink: var\(--ink\)/);
  assert.match(paint, /--mr-kind-action: var\(--accent\)/);
});

test('every public page turns on the shared buttons and keeps menus and media controls plain', async () => {
  const pages = await publicSources(new URL('.', root).pathname);
  const danish = (await publicSources(new URL('da/', root).pathname)).map(file => 'da/' + file);
  assert.ok(pages.length > 20 && danish.length > 20);
  for (const page of [...pages, ...danish]) {
    const html = await text(page);
    if (!html.includes('href="/css/site.css"')) continue; // standalone report downloads carry their own styles
    const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? '';
    assert.match(htmlTag, /\slang="(?:en|da)"(?=\s|>)/, page);
    assert.match(htmlTag, /\sdata-mr-theme="white"(?=\s|>)/, page);
    assert.match(htmlTag, /\sdata-mr-buttons="kinds"(?=\s|>)/, page);
    const isPilotHomepage = page === 'index.html' || page === 'da/index.html';
    assert.equal(/\sdata-mr-design="v05"(?=\s|>)/.test(htmlTag), isPilotHomepage, page + ': scope the design pilot to the homepages');
    assert.match(html, /<link rel="preload" href="\/css\/brand-tokens\.css" as="style">\s*<link rel="stylesheet" href="\/css\/site\.css">/, `${page}: brand tokens start with the page`);
    assert.doesNotMatch(html, /class="button button-(?:secondary|light)"(?! data-variant="outline")/, `${page}: quiet buttons keep an outline`);
    assert.doesNotMatch(html, /class="(?:nav-toggle|button hero-media-play|mini-demo-restart)"(?! data-mr-button="plain")/, `${page}: menu and media controls keep their own look`);
  }
});

test('writing the first-paint slice twice changes nothing', async () => {
  const site = await text('css/site.css');
  const slice = criticalCss(await readFile(new URL(SERVED_CSS, root)));
  assert.equal(withFirstPaint(site, slice), site);
});

test('site.js installs the hover line on every page, Danish names on Danish pages, and loads the rest of the sheet after the page', async () => {
  const site = await text('js/site.js');
  assert.match(site, /getAttribute\('data-mr-buttons'\) === 'kinds'/);
  assert.match(site, /window\.addEventListener\('load', function \(\) \{[\s\S]*?href = '\/css\/whitelabel\.css'/);
  assert.doesNotMatch(site, /root\.lang === 'en'/, 'the package speaks Danish since 0.2.0');
  assert.match(site, /import\('\/js\/whitelabel\/hints\.js'\)\.then\(function \(whitelabel\) \{\s*whitelabel\.installButtonHints\(root\.lang === 'da' \? \{ pageNames: danishPageNames \} : \{\}\);/);
  const names = site.match(/var danishPageNames = \{([\s\S]*?)\};/)?.[1] ?? '';
  const danishFolders = (await publicSources(new URL('da/', root).pathname)).map(file => file.split('/')[0]).filter(part => !part.includes('.'));
  for (const folder of new Set(danishFolders)) {
    if (['cases', 'foodtrader'].includes(folder)) continue; // product and case names read the same in Danish
    assert.match(names, new RegExp(`(?:^|\\s|')${folder}'?:`), `name /da/${folder}/ in Danish`);
  }
});
