import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { differences, flatten, loadTokens, plan, pull, render, themeTokens } from '../tools/design-tokens.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the CSS variables match design-tokens/', async () => {
  assert.deepEqual(differences(await plan(root)), [], 'Run `npm run tokens:build`.');
});

test('every token in this site\'s sets reaches a CSS variable', async () => {
  const tokens = await loadTokens(root);
  const used = new Set();
  const visit = (template, themed) => {
    for (const [, name] of template.matchAll(/\{([^{}|]+)(?:\|[a-z]+)?\}/g)) {
      used.add(name);
      visit(String(themed.get(name)?.value ?? ''), themed);
    }
  };
  for (const output of tokens.config.outputs) {
    const themed = themeTokens(tokens, output.theme);
    for (const template of Object.values(output.variables)) visit(template, themed);
  }
  for (const [set, entries] of tokens.sets) {
    for (const name of entries.keys()) assert.ok(used.has(name), `${set}: ${name} is not written to any CSS variable`);
  }
});

test('a colour changed in the tokens is written to both stylesheets that use it', async () => {
  const tokens = await loadTokens(root);
  tokens.sets.get('mr-software/colours').set('color.accent', { value: '#123456', type: 'color' });
  const diff = differences(await plan(root, tokens));
  assert.ok(diff.includes('css/brand-tokens.css --accent: #8a1c2c -> #123456'), diff.join('\n'));
  assert.ok(diff.includes('commercial/src/styles/tokens.css --accent: #8a1c2c -> #123456'), diff.join('\n'));
  assert.ok(diff.includes('css/brand-tokens.css --accent-tint: #8a1c2c -> #123456'), diff.join('\n'));
});

test('sizes, fluid sizes, colours and references render the way the stylesheets write them', () => {
  const tokens = flatten({
    size: { small: { $value: '13px', $type: 'fontSizes' }, big: { $value: '4.75rem', $type: 'fontSizes' } },
    space: { one: { $value: '8', $type: 'spacing' } },
    color: { line: { $value: 'rgba(24, 21, 19, 0.12)', $type: 'color' }, text: { $value: '{color.ink}', $type: 'color' }, ink: { $value: '#181513', $type: 'color' } },
  });
  assert.equal(render('{size.small|rem}', tokens), '.8125rem');
  assert.equal(render('clamp({size.small|rem}, 1vw, {size.big|rem})', tokens), 'clamp(.8125rem, 1vw, 4.75rem)');
  assert.equal(render('{space.one}', tokens), '8px');
  assert.equal(render('{color.line}', tokens), 'rgba(24, 21, 19, .12)');
  assert.equal(render('{color.text}', tokens), '#181513');
  assert.throws(() => render('{color.missing}', tokens), /unknown token "color.missing"/);
});

test('a Penpot export updates only this site\'s sets and themes', async () => {
  const copy = await mkdtemp(join(tmpdir(), 'design-tokens-'));
  try {
    for (const path of ['design-tokens', 'css/brand-tokens.css', 'css/site.css', 'commercial/src/styles/tokens.css']) {
      await cp(join(root, path), join(copy, path), { recursive: true });
    }
    const { sets, themes, metadata } = await loadTokens(root);
    const read = async name => JSON.parse(await readFile(join(root, 'design-tokens', name + '.json'), 'utf8'));
    const exported = {
      ...Object.fromEntries(await Promise.all(metadata.tokenSetOrder.map(async name => [name, await read(name)]))),
      'shoppy/shop': { color: { 'muted-strong': { $value: '#4d4843', $type: 'color' } } },
      $themes: [...themes.map(t => ({ id: 'from-penpot', ...t })), { name: 'shop.mrsoftware.dk', group: 'Site', selectedTokenSets: { 'shoppy/shop': 'enabled' } }],
      $metadata: { tokenSetOrder: [...metadata.tokenSetOrder, 'shoppy/shop'] },
    };
    exported['mr-software/colours'].color.accent.$value = '#123456';
    await writeFile(join(copy, 'export.json'), JSON.stringify(exported));
    assert.equal(sets.size, 3);

    await pull(copy, join(copy, 'export.json'));

    const css = await readFile(join(copy, 'css/brand-tokens.css'), 'utf8');
    assert.match(css, /--accent: #123456;/);
    const pulled = await loadTokens(copy);
    assert.deepEqual([...pulled.sets.keys()], metadata.tokenSetOrder);
    assert.deepEqual(pulled.themes.map(t => t.name), ['mrsoftware.dk', 'demos.mrsoftware.dk']);
    assert.ok(pulled.themes.every(t => !('id' in t)));
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});
