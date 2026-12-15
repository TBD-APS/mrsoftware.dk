// Design tokens are the source of the site's CSS variables.
//
// design-tokens/ holds the tokens in the W3C design tokens format, in the folder layout token tools share:
// one JSON file per token set, plus $themes.json and $metadata.json. css.json names the CSS variables
// each theme writes. The FigCraft file "MR Software websites" holds the same tokens as variables: one
// collection per theme group (Site), one mode per theme. A change made there reaches the site through
// `pull`, then a pull request.
//
//   node tools/design-tokens.mjs build                write the token values into the CSS files
//   node tools/design-tokens.mjs check                fail when a CSS value differs from its token
//   node tools/design-tokens.mjs export --to <path>   write the tokens as FigCraft variables: into a .figcraft
//                                                     file, or as the variables JSON FigCraft imports
//   node tools/design-tokens.mjs pull --from <path>   read the variables back from a .figcraft file or a
//                                                     FigCraft variables JSON, update the tokens, then build
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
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
    if ('$value' in node) out.set(name, { value: node.$value, type: node.$type ?? '', description: node.$description ?? '' });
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

// FigCraft keeps the tokens as variables: one collection per theme group, one mode per theme, and a
// variable per token, named with slashes ("color.accent" is "color/accent"). The JSON is the local
// variables document FigCraft's variable.import reads and variable.export writes.
const themeId = theme => (theme.group ? theme.group + '/' : '') + theme.name;
const variableName = token => token.replaceAll('.', '/');
const tokenName = variable => variable.replaceAll('/', '.');
const SIZE_TYPES = ['spacing', 'sizing', 'dimension', 'borderRadius', 'borderWidth', 'fontSizes'];
const variableType = type => type === 'color' ? 'COLOR' : SIZE_TYPES.includes(type) ? 'FLOAT' : 'STRING';
const round = (n, digits) => Number(n.toFixed(digits));

function rgba(name, value) {
  const hex = value.match(/^#([\da-f]{3,8})$/i);
  if (hex && [3, 6, 8].includes(hex[1].length)) {
    const digits = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    const [r, g, b, a = 255] = digits.match(/../g).map(pair => parseInt(pair, 16));
    return { r, g, b, a: round(a / 255, 3) };
  }
  const m = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/i)
    ?? fail(`"${name}" is not a hex or rgb colour: ${value}`);
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: round(a, 3) };
}

// A token's value in FigCraft's form: an alias to another variable, a colour, a number of pixels or text.
function variableValue(name, entry, tokens, ids) {
  const alias = entry.value.trim().match(/^\{([^{}|]+)\}$/);
  if (alias && ids.has(alias[1].trim())) return { type: 'VARIABLE_ALIAS', id: ids.get(alias[1].trim()) };
  const { value, type } = resolveToken(tokens, name);
  if (type === 'color') {
    const c = rgba(name, value);
    return { r: round(c.r / 255, 6), g: round(c.g / 255, 6), b: round(c.b / 255, 6), a: c.a };
  }
  if (SIZE_TYPES.includes(type)) return pixels(name, value);
  return value;
}

export function toFigcraft(tokens) {
  const variableCollections = {}, variables = {};
  for (const group of [...new Set(tokens.themes.map(t => t.group ?? ''))]) {
    const collectionId = 'VariableCollectionId:' + (group || 'Tokens');
    const themes = tokens.themes.filter(t => (t.group ?? '') === group);
    const modes = themes.map((theme, i) => ({ modeId: `${collectionId}/${i + 1}`, name: theme.name }));
    const themed = themes.map(theme => themeTokens(tokens, themeId(theme)));
    const names = [...new Set(themed.flatMap(map => [...map.keys()]))];
    const ids = new Map(names.map(name => [name, `VariableID:${group || 'Tokens'}/${variableName(name)}`]));
    for (const name of names) {
      const first = themed.find(map => map.has(name)).get(name);
      const valuesByMode = {};
      // A theme without the token shows the first theme's value, so every mode has one.
      themed.forEach((map, i) => {
        valuesByMode[modes[i].modeId] = variableValue(name, map.has(name) ? map.get(name) : first, map.has(name) ? map : themed.find(m => m.has(name)), ids);
      });
      variables[ids.get(name)] = {
        id: ids.get(name), key: ids.get(name), name: variableName(name), variableCollectionId: collectionId,
        resolvedType: variableType(first.type), description: first.description ?? '', valuesByMode,
        scopes: ['ALL_SCOPES'], codeSyntax: {}, hiddenFromPublishing: false, remote: false,
      };
    }
    variableCollections[collectionId] = {
      id: collectionId, key: collectionId, name: group || 'Tokens', modes, defaultModeId: modes[0].modeId,
      variableIds: [...ids.values()], hiddenFromPublishing: false, remote: false,
    };
  }
  return { status: 200, error: false, meta: { variableCollections, variables } };
}

// Two values are the same when they draw the same: #fff is rgb(255, 255, 255), 1rem is 16px.
function canonical(name, value, type) {
  const text = String(value).trim();
  if (/^\{[^{}]+\}$/.test(text)) return text.replace(/\s+/g, '');
  if (type === 'color') return JSON.stringify(rgba(name, text));
  if (SIZE_TYPES.includes(type)) return String(pixels(name, text));
  return text;
}

// A FigCraft value in the token's own notation, keeping its unit.
function tokenValue(name, value, current, byId) {
  if (value && value.type === 'VARIABLE_ALIAS') {
    const target = byId.get(value.id) ?? fail(`"${name}" refers to a variable FigCraft did not export`);
    return `{${tokenName(target.name)}}`;
  }
  if (current.type === 'color') {
    if (typeof value !== 'object' || value === null) fail(`"${name}" is not a colour in FigCraft`);
    const [r, g, b] = [value.r, value.g, value.b].map(c => Math.round(c * 255));
    const a = round(value.a ?? 1, 3);
    if (a === 1) return '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('');
    return `rgba(${r}, ${g}, ${b}, ${number(a)})`;
  }
  if (SIZE_TYPES.includes(current.type)) {
    if (typeof value !== 'number') fail(`"${name}" is not a number in FigCraft`);
    return /rem\s*$/.test(current.value) ? number(value / 16) + 'rem' : number(value) + 'px';
  }
  return String(value);
}

// The set each theme takes a token from: the last of its enabled sets that has it.
function owners(tokens, group) {
  const out = new Map();
  for (const theme of tokens.themes.filter(t => (t.group ?? '') === group)) {
    for (const set of tokens.metadata.tokenSetOrder) {
      if (theme.selectedTokenSets?.[set] !== 'enabled') continue;
      for (const name of tokens.sets.get(set).keys()) out.set(`${theme.name}\u0000${name}`, set);
    }
  }
  return out;
}

// The token values FigCraft's variables give, per set: [{ set, name, from, to }]. A token that several
// themes take from one set must have one value in all their modes.
export function fromFigcraft(tokens, doc) {
  const meta = doc.meta ?? doc;
  const collections = Object.values(meta.variableCollections ?? fail('the FigCraft variables have no collections'));
  const all = Object.values(meta.variables ?? {});
  const byId = new Map(all.map(v => [v.id, v]));
  const changes = [], seen = new Set();
  for (const group of [...new Set(tokens.themes.map(t => t.group ?? ''))]) {
    const collection = collections.find(c => c.name === (group || 'Tokens')) ?? fail(`FigCraft has no variable collection "${group}"`);
    const modes = new Map(collection.modes.map(m => [m.name, m.modeId]));
    const byName = new Map(all.filter(v => v.variableCollectionId === collection.id).map(v => [v.name, v]));
    const from = owners(tokens, group);
    for (const set of tokens.metadata.tokenSetOrder) {
      for (const [name, current] of tokens.sets.get(set)) {
        const themes = tokens.themes.filter(t => (t.group ?? '') === group && from.get(`${t.name}\u0000${name}`) === set);
        if (!themes.length) continue;
        const variable = byName.get(variableName(name)) ?? fail(`FigCraft has no variable "${variableName(name)}" in "${collection.name}"`);
        seen.add(variable.id);
        const values = new Map();
        for (const theme of themes) {
          const modeId = modes.get(theme.name) ?? fail(`FigCraft has no mode "${theme.name}" in "${collection.name}"`);
          const value = tokenValue(name, variable.valuesByMode?.[modeId], current, byId);
          const same = canonical(name, value, current.type) === canonical(name, current.value, current.type);
          const key = same ? '' : canonical(name, value, current.type);
          if (!values.has(key)) values.set(key, { value: same ? current.value : value, modes: [] });
          values.get(key).modes.push(theme.name);
        }
        if (values.size > 1) {
          fail(`${set} gives "${name}" to ${themes.map(t => t.name).join(' and ')}, but their modes in FigCraft differ: `
            + [...values.values()].map(v => `${v.value} (${v.modes.join(', ')})`).join(', ')
            + '. Give the modes one value, or give the site its own token.');
        }
        const [{ value }] = values.values();
        if (value !== current.value) changes.push({ set, name, from: current.value, to: value });
      }
    }
    for (const variable of byName.values()) {
      if (!seen.has(variable.id)) changes.push({ set: null, name: tokenName(variable.name), from: null, to: null });
    }
  }
  return changes;
}

const exec = promisify(execFile);

// Runs FigCraft's command-line tool on a .figcraft file: one variables command, as one step.
async function figcraft(command, params, file, out) {
  const dir = await mkdtemp(join(tmpdir(), 'figcraft-'));
  try {
    const script = join(dir, 'script.json');
    await writeFile(script, JSON.stringify([{ command, params: { ...params, path: params.path && join(dir, params.path) } }]));
    const args = ['run', script, '--in', file, ...(out ? ['--out', out] : [])];
    const { stdout } = await exec(process.env.FIGCRAFT_CLI || 'figcraft-cli', args, { maxBuffer: 64 << 20 })
      .catch(error => fail(error.code === 'ENOENT' ? 'figcraft-cli was not found. Install FigCraft, or use a variables JSON file.' : error.message));
    const step = JSON.parse(stdout.trim().split('\n').pop());
    if (!step.ok) fail(`FigCraft ${command} failed: ${JSON.stringify(step.error ?? step)}`);
    return params.path ? JSON.parse(await readFile(join(dir, params.path), 'utf8')) : step.result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Writes the tokens into a .figcraft file's variables, or as a variables JSON file.
export async function exportTokens(root, to) {
  const doc = toFigcraft(await loadTokens(root));
  if (!to.endsWith('.figcraft')) return writeFile(resolve(to), json(doc));
  const dir = await mkdtemp(join(tmpdir(), 'figcraft-'));
  try {
    await writeFile(join(dir, 'variables.json'), json(doc));
    await figcraft('variable.import', { variables: join(dir, 'variables.json') }, resolve(to), resolve(to));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Reads the variables from a .figcraft file or a variables JSON, writes the changed token values into
// their set files, then builds the CSS. Returns the token changes, and variables no token has.
export async function pull(root, from) {
  const tokens = await loadTokens(root);
  const path = resolve(from);
  const doc = path.endsWith('.figcraft')
    ? await figcraft('variable.export', { format: 'json', path: 'variables.json' }, path)
    : JSON.parse(await readFile(path, 'utf8'));
  const changes = fromFigcraft(tokens, doc);
  // The new values must render before any file is written.
  for (const { set, name, to } of changes) if (set) tokens.sets.get(set).set(name, { ...tokens.sets.get(set).get(name), value: to });
  await plan(root, tokens);
  for (const set of new Set(changes.filter(c => c.set).map(c => c.set))) {
    const list = changes.filter(c => c.set === set);
    const file = join(root, TOKENS, set + '.json');
    const tree = JSON.parse(await readFile(file, 'utf8'));
    for (const { name, to } of list) name.split('.').reduce((node, key) => node[key], tree).$value = to;
    await writeFile(file, json(tree));
  }
  return { changes, css: await build(root) };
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
    } else if (command === 'export' && flag === '--to' && path) {
      await exportTokens(defaultRoot, path);
      console.log(`Wrote the tokens as FigCraft variables to ${path}.`);
    } else if (command === 'pull' && flag === '--from' && path) {
      const { changes, css } = await pull(defaultRoot, path);
      const tokens = changes.filter(c => c.set).map(c => `${c.set} ${c.name}: ${c.from} -> ${c.to}`);
      const unknown = changes.filter(c => !c.set).map(c => c.name);
      console.log(tokens.length ? 'Tokens:\n' + tokens.join('\n') : 'No token changes.');
      if (css.length) console.log('CSS:\n' + css.join('\n'));
      if (unknown.length) console.log('Skipped variables this repository has no token for: ' + unknown.join(', '));
    } else {
      console.error('Usage: node tools/design-tokens.mjs build | check | export --to <file> | pull --from <file>');
      process.exit(2);
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
