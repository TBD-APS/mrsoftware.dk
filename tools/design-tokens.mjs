// Design tokens are the source of the site's CSS variables.
//
// design-tokens/ holds the tokens in the W3C design tokens format, laid out the way Penpot exports them:
// one JSON file per token set, plus $themes.json and $metadata.json. css.json names the CSS variables
// each theme writes. The Penpot file "MR Software websites" holds the same sets, so a change made there
// reaches the site through `pull`, then `build`, then a pull request.
//
//   node tools/design-tokens.mjs build              write the token values into the CSS files
//   node tools/design-tokens.mjs check              fail when a CSS value differs from its token
//   node tools/design-tokens.mjs pull               fetch this site's sets from Penpot (PENPOT_ACCESS_TOKEN)
//   node tools/design-tokens.mjs pull --from <path> read a Penpot token export (a JSON file or folder) instead
import { readFile, writeFile, readdir, mkdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS = 'design-tokens';
const fail = message => { throw new Error('Design tokens: ' + message); };
const json = value => JSON.stringify(value, null, 2) + '\n';

export async function loadTokens(root = defaultRoot) {
  const dir = join(root, TOKENS);
  const config = JSON.parse(await readFile(join(dir, 'css.json'), 'utf8'));
  const metadata = JSON.parse(await readFile(join(dir, '$metadata.json'), 'utf8'));
  const themes = JSON.parse(await readFile(join(dir, '$themes.json'), 'utf8'));
  const sets = new Map();
  for (const name of metadata.tokenSetOrder ?? fail('$metadata.json has no tokenSetOrder')) {
    sets.set(name, flatten(JSON.parse(await readFile(join(dir, name + '.json'), 'utf8'))));
  }
  return { config, metadata, themes, sets };
}

// Nested groups become dotted names: { color: { ink: { $value } } } is "color.ink".
export function flatten(tree, prefix = '', out = new Map()) {
  for (const [key, node] of Object.entries(tree)) {
    if (key.startsWith('$')) continue;
    if (!node || typeof node !== 'object') fail(`"${prefix + key}" is not a token or group`);
    const name = prefix + key;
    if ('$value' in node) out.set(name, { value: node.$value, type: node.$type ?? '' });
    else flatten(node, name + '.', out);
  }
  return out;
}

// A theme's tokens: its enabled sets in set order, a later set overriding an earlier one.
export function themeTokens({ metadata, themes, sets }, id) {
  const theme = themes.find(t => (t.group ? t.group + '/' : '') + t.name === id) ?? fail(`no theme "${id}" in $themes.json`);
  const merged = new Map();
  for (const name of metadata.tokenSetOrder) {
    if (theme.selectedTokenSets?.[name] !== 'enabled') continue;
    for (const [token, entry] of sets.get(name) ?? fail(`theme "${id}" uses unknown set "${name}"`)) merged.set(token, entry);
  }
  return merged;
}

function resolveToken(tokens, name, seen = []) {
  const entry = tokens.get(name) ?? fail(`unknown token "${name}"`);
  if (seen.includes(name)) fail('circular reference: ' + [...seen, name].join(' -> '));
  if (typeof entry.value !== 'string') fail(`"${name}" must have a text value`);
  const value = entry.value.replace(/\{([^{}]+)\}/g, (_, ref) => resolveToken(tokens, ref.trim(), [...seen, name]).value);
  return { value: value.trim(), type: entry.type };
}

// Numbers as the stylesheets write them: no trailing zeros and no leading zero before the point.
const number = n => String(Number(n.toFixed(4))).replace(/^(-?)0\./, '$1.');

function pixels(name, value) {
  const m = value.match(/^(-?[\d.]+)\s*(px|rem)?$/) ?? fail(`"${name}" is not a size in px or rem: ${value}`);
  return Number(m[1]) * (m[2] === 'rem' ? 16 : 1);
}

function format(name, { value, type }, unit) {
  if (unit === 'rem') return number(pixels(name, value) / 16) + 'rem';
  if (unit === 'px') return number(pixels(name, value)) + 'px';
  if (unit) fail(`unknown unit "${unit}" for "${name}"`);
  if (type === 'color') {
    if (/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return value;
    const m = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/i)
      ?? fail(`"${name}" is not a hex or rgb colour: ${value}`);
    const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    return alpha === 1 ? `rgb(${m[1]}, ${m[2]}, ${m[3]})` : `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${number(alpha)})`;
  }
  if (['spacing', 'sizing', 'dimension', 'borderRadius', 'borderWidth', 'fontSizes'].includes(type)) return number(pixels(name, value)) + 'px';
  return value;
}

// "{color.ink}" or "clamp({font-size.display-min|rem}, 1.5rem + 3.4vw, {font-size.display-max|rem})".
export function render(template, tokens) {
  return template.replace(/\{([^{}|]+)(?:\|([a-z]+))?\}/g, (_, name, unit) => format(name.trim(), resolveToken(tokens, name.trim()), unit));
}

// Blank out comments and strings so a search of the copy only sees CSS syntax; positions stay the same.
function mask(css) {
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, m => m.replace(/[^\n]/g, ' '));
}

const normal = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();

// The body of the one rule with this selector, at the top level or inside the named @media rule.
export function findRule(css, selector, media) {
  const plain = mask(css), stack = [], found = [];
  let start = 0;
  for (let i = 0; i < plain.length; i++) {
    const c = plain[i];
    if (c === ';') start = i + 1;
    else if (c === '{') { stack.push({ prelude: normal(css.slice(start, i)), body: i + 1 }); start = i + 1; }
    else if (c === '}') {
      const rule = stack.pop() ?? fail('unbalanced braces');
      const parents = stack.map(r => r.prelude);
      if (rule.prelude === normal(selector) && (media ? parents.length === 1 && parents[0] === normal(media) : parents.length === 0)) found.push({ start: rule.body, end: i });
      start = i + 1;
    }
  }
  if (found.length !== 1) fail(`expected one "${selector}" rule${media ? ' in ' + media : ''}, found ${found.length}`);
  return found[0];
}

// Every custom property declared directly in the rule, with the position of its value.
export function declarations(css, { start, end }) {
  const plain = mask(css), out = new Map();
  const pattern = /(--[a-z0-9-]+)\s*:/gi;
  pattern.lastIndex = start;
  for (let m; (m = pattern.exec(plain)) && m.index < end;) {
    // Skip spaces in the source, not the masked copy: a value can start with a string.
    let valueStart = pattern.lastIndex;
    while (valueStart < end && /\s/.test(css[valueStart])) valueStart++;
    let i = valueStart, depth = 0;
    for (; i < end; i++) {
      if (plain[i] === '(') depth++;
      else if (plain[i] === ')') depth--;
      else if (plain[i] === ';' && depth === 0) break;
    }
    let valueEnd = i;
    while (valueEnd > valueStart && /\s/.test(css[valueEnd - 1])) valueEnd--;
    out.set(m[1], { start: valueStart, end: valueEnd, value: css.slice(valueStart, valueEnd) });
    pattern.lastIndex = i;
  }
  return out;
}

// The CSS each output wants, per file: { file: [{ name, want, have, start, end }] }.
export async function plan(root = defaultRoot, loaded) {
  const tokens = loaded ?? await loadTokens(root);
  const files = new Map();
  for (const output of tokens.config.outputs) {
    if (!files.has(output.file)) files.set(output.file, { css: await readFile(join(root, output.file), 'utf8'), changes: [] });
    const file = files.get(output.file);
    const themed = themeTokens(tokens, output.theme);
    const found = declarations(file.css, findRule(file.css, output.selector, output.media));
    for (const [name, template] of Object.entries(output.variables)) {
      const at = found.get(name) ?? fail(`${output.file} "${output.selector}" does not declare ${name}`);
      file.changes.push({ name, want: render(template, themed), have: at.value, start: at.start, end: at.end });
    }
  }
  return files;
}

export function differences(files) {
  const out = [];
  for (const [file, { changes }] of files) {
    for (const c of changes) if (c.want !== c.have) out.push(`${file} ${c.name}: ${c.have} -> ${c.want}`);
  }
  return out;
}

export async function build(root) {
  const files = await plan(root);
  for (const [file, { css, changes }] of files) {
    let next = css;
    for (const c of [...changes].sort((a, b) => b.start - a.start)) next = next.slice(0, c.start) + c.want + next.slice(c.end);
    if (next !== css) await writeFile(join(root, file), next);
  }
  return differences(files);
}

// Penpot's token export, as one JSON document or as a folder: sets by name, plus $themes and $metadata.
async function readExport(path) {
  if (!(await stat(path)).isDirectory()) return JSON.parse(await readFile(path, 'utf8'));
  const doc = {};
  const walk = async (dir, prefix) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, prefix + entry.name + '/');
      else if (entry.name.endsWith('.json')) doc[prefix + entry.name.slice(0, -5)] = JSON.parse(await readFile(full, 'utf8'));
    }
  };
  await walk(path, '');
  return doc;
}

async function fetchPenpot(fileId) {
  const token = process.env.PENPOT_ACCESS_TOKEN || fail('set PENPOT_ACCESS_TOKEN to a Penpot personal access token');
  const base = process.env.PENPOT_URL || 'https://design.penpot.app';
  const response = await fetch(`${base}/api/main/methods/get-file-tokens`, {
    method: 'POST',
    headers: { authorization: `Token ${token}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ fileId }),
  });
  if (!response.ok) fail(`Penpot answered ${response.status} for file ${fileId}`);
  return (await response.json()) ?? fail('the Penpot file has no tokens');
}

// Keeps this site's sets and themes from a Penpot export, writes them in the folder layout, then builds the CSS.
export async function pull(root, from) {
  const dir = join(root, TOKENS);
  const { config } = await loadTokens(root);
  const doc = from ? await readExport(resolve(from)) : await fetchPenpot(config.penpot.fileId);
  const sets = config.penpot.sets;
  for (const name of sets) {
    const tree = doc[name] ?? fail(`the Penpot export has no token set "${name}"`);
    await mkdir(dirname(join(dir, name + '.json')), { recursive: true });
    await writeFile(join(dir, name + '.json'), json(tree));
  }
  const used = new Set(config.outputs.map(o => o.theme));
  const themes = (doc.$themes ?? []).filter(t => used.has((t.group ? t.group + '/' : '') + t.name))
    .map(({ id, ...theme }) => ({ ...theme, selectedTokenSets: Object.fromEntries(Object.entries(theme.selectedTokenSets ?? {}).filter(([set]) => sets.includes(set))) }));
  for (const theme of used) if (!themes.some(t => (t.group ? t.group + '/' : '') + t.name === theme)) fail(`the Penpot export has no theme "${theme}"`);
  const order = (doc.$metadata?.tokenSetOrder ?? sets).filter(name => sets.includes(name));
  await writeFile(join(dir, '$themes.json'), json(themes));
  await writeFile(join(dir, '$metadata.json'), json({ tokenSetOrder: [...order, ...sets.filter(s => !order.includes(s))] }));
  return build(root);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, flag, path] = process.argv.slice(2);
  try {
    if (command === 'check') {
      const diff = differences(await plan(defaultRoot));
      if (diff.length) { console.error('CSS differs from design-tokens/. Run `npm run tokens:build`.\n' + diff.join('\n')); process.exit(1); }
      console.log('CSS matches design-tokens/.');
    } else if (command === 'build') {
      const diff = await build(defaultRoot);
      console.log(diff.length ? 'Updated:\n' + diff.join('\n') : 'CSS already matches design-tokens/.');
    } else if (command === 'pull') {
      const diff = await pull(defaultRoot, flag === '--from' ? path ?? fail('--from needs a path') : undefined);
      console.log(diff.length ? 'Updated:\n' + diff.join('\n') : 'No CSS changes.');
    } else {
      console.error('Usage: node tools/design-tokens.mjs build | check | pull [--from <export>]');
      process.exit(2);
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
