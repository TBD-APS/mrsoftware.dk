import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { differences, flatten, fromFigcraft, loadTokens, plan, pull, render, themeTokens, toFigcraft } from '../tools/design-tokens.mjs';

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

const accent = { r: 0x12 / 255, g: 0x34 / 255, b: 0x56 / 255, a: 1 };
const modeOf = (doc, name) => Object.values(doc.meta.variableCollections)[0].modes.find(m => m.name === name).modeId;

test('the tokens become FigCraft variables: one Site collection, a mode per site', async () => {
  const doc = toFigcraft(await loadTokens(root));
  const [site, ...others] = Object.values(doc.meta.variableCollections);
  assert.equal(others.length, 0);
  assert.equal(site.name, 'Site');
  assert.deepEqual(site.modes.map(m => m.name), ['mrsoftware.dk', 'demos.mrsoftware.dk']);
  const variable = name => Object.values(doc.meta.variables).find(v => v.name === name);
  assert.deepEqual(variable('color/accent').valuesByMode[modeOf(doc, 'demos.mrsoftware.dk')], { r: 0.541176, g: 0.109804, b: 0.172549, a: 1 });
  assert.equal(variable('color/hairline').valuesByMode[modeOf(doc, 'mrsoftware.dk')].a, 0.16);
  assert.equal(variable('font-size/display-max').valuesByMode[modeOf(doc, 'mrsoftware.dk')], 76);
  assert.equal(variable('font/serif').resolvedType, 'STRING');
});

test('the tokens come back from FigCraft unchanged, references included', async () => {
  const tokens = await loadTokens(root);
  assert.deepEqual(fromFigcraft(tokens, toFigcraft(tokens)), []);
  tokens.sets.get('mr-software/colours').set('color.accent-ink', { value: '{color.paper}', type: 'color', description: '' });
  const doc = toFigcraft(tokens);
  const inkOnAccent = Object.values(doc.meta.variables).find(v => v.name === 'color/accent-ink');
  assert.equal(inkOnAccent.valuesByMode[modeOf(doc, 'mrsoftware.dk')].type, 'VARIABLE_ALIAS');
  assert.deepEqual(fromFigcraft(tokens, doc), []);
});

test('a colour changed in FigCraft is written into its token set and both stylesheets', async () => {
  const copy = await mkdtemp(join(tmpdir(), 'design-tokens-'));
  try {
    for (const path of ['design-tokens', 'css/brand-tokens.css', 'css/site.css', 'css/homepage-design-v05.css', 'commercial/src/styles/tokens.css']) {
      await cp(join(root, path), join(copy, path), { recursive: true });
    }
    const doc = toFigcraft(await loadTokens(root));
    const variable = Object.values(doc.meta.variables).find(v => v.name === 'color/accent');
    for (const mode of Object.keys(variable.valuesByMode)) variable.valuesByMode[mode] = accent;
    await writeFile(join(copy, 'variables.json'), JSON.stringify(doc));

    const { changes, css } = await pull(copy, join(copy, 'variables.json'));

    assert.deepEqual(changes, [{ set: 'mr-software/colours', name: 'color.accent', from: '#8a1c2c', to: '#123456' }]);
    assert.ok(css.includes('commercial/src/styles/tokens.css --accent: #8a1c2c -> #123456'), css.join('\n'));
    assert.match(await readFile(join(copy, 'css/brand-tokens.css'), 'utf8'), /--accent: #123456;/);
    const colours = JSON.parse(await readFile(join(copy, 'design-tokens/mr-software/colours.json'), 'utf8'));
    assert.equal(colours.color.accent.$value, '#123456');
    assert.equal(colours.color.accent.$description, 'Bordeaux from the logo: links, primary actions, selection and focus.');
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});

test('a shared token changed for one site only stops the pull', async () => {
  const tokens = await loadTokens(root);
  const doc = toFigcraft(tokens);
  Object.values(doc.meta.variables).find(v => v.name === 'color/accent').valuesByMode[modeOf(doc, 'demos.mrsoftware.dk')] = accent;
  assert.throws(() => fromFigcraft(tokens, doc), /mr-software\/colours gives "color.accent" to mrsoftware.dk and demos.mrsoftware.dk, but their modes in FigCraft differ/);
});

const sharedTokenReminder = 'base.json, colours.json and shared-tokens.lock must stay identical in both TBD-APS/mrsoftware.dk and TBD-APS/shoppy.';

test('the shared mr-software tokens match the lock held with shoppy', async () => {
  const directory = join(root, 'design-tokens/mr-software');
  const lock = JSON.parse(await readFile(join(directory, 'shared-tokens.lock'), 'utf8'));
  assert.equal(lock.schemaVersion, 1, `shared-tokens.lock schemaVersion must be 1. ${sharedTokenReminder}`);
  assert.deepEqual(lock.consumers, ['TBD-APS/mrsoftware.dk', 'TBD-APS/shoppy'], `shared-tokens.lock must name both consumers. ${sharedTokenReminder}`);
  const mismatches = [];
  for (const name of ['base.json', 'colours.json']) {
    const hash = createHash('sha256').update(await readFile(join(directory, name))).digest('hex');
    if (hash !== lock.files?.[name]) mismatches.push(`${name} sha256 ${hash} does not match shared-tokens.lock (${lock.files?.[name] ?? 'missing'})`);
  }
  assert.deepEqual(mismatches, [], `${mismatches.join('\n')}\n${sharedTokenReminder}`);
});
