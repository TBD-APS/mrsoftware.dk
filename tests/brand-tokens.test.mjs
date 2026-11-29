import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const css = await readFile(new URL('css/brand-tokens.css', root), 'utf8');
const site = await readFile(new URL('css/site.css', root), 'utf8');
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
const allowed = new Set([
  'ink', 'paper', 'paper-raised', 'muted-on-light', 'muted-on-rose',
  'accent', 'accent-hover', 'accent-tint', 'accent-ink',
  'rose', 'night', 'on-night', 'ok', 'warn', 'bad', 'brand-logo',
]);
const hex = /^#[\da-f]{3}(?:[\da-f]{3})?$/i;
const logo = /^url\("(\/assets\/images\/brand\/[a-z0-9][a-z0-9._-]*\.(?:svg|png|webp))"\)$/i;
const pairs = [
  ['ink', 'paper'], ['ink', 'paper-raised'], ['muted-on-light', 'paper'],
  ['muted-on-rose', 'rose'], ['accent', 'paper'], ['accent-hover', 'paper'],
  ['accent-ink', 'accent'], ['accent-ink', 'accent-hover'], ['on-night', 'night'],
];

function luminance(value) {
  let h = value.slice(1);
  if (h.length === 3) h = [...h].map(x => x + x).join('');
  const c = h.match(/../g).map(x => parseInt(x, 16) / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}

function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + .05) / (low + .05);
}

test('there is one default brand source and one opt-in public logo hook', () => {
  assert.match(site, /^\s*(?:\/\*[\s\S]*?\*\/\s*)?@import url\("\/css\/brand-tokens\.css"\);/);
  assert.match(site, /:root\[data-brand\] \.brand-logo \{ content: var\(--brand-logo, normal\); \}/);
  for (const token of allowed) assert.doesNotMatch(site, new RegExp(`^\\s*--${token}:`, 'm'));
});

test('each brand can override only valid colors and a checked-in logo, with readable contrast', async () => {
  const block = /([^{}]+)\{([^{}]*)\}/g;
  assert.equal(rules.replace(block, '').trim(), '');
  const brands = [...rules.matchAll(block)];
  assert.equal(brands[0]?.[1].trim(), ':root');
  const seen = new Set();
  const defaults = new Map();
  for (const [, prefix, body] of brands) {
    const selector = prefix.trim();
    const isDefault = selector === ':root';
    assert.ok(isDefault || /^:root\[data-brand="[a-z0-9]+(?:-[a-z0-9]+)*"\]$/.test(selector), selector);
    assert.ok(!seen.has(selector), `Duplicate selector: ${selector}`);
    seen.add(selector);
    const palette = isDefault ? defaults : new Map(defaults);
    const declared = new Set();
    for (const entry of body.split(';').map(x => x.trim()).filter(Boolean)) {
      const [, key, value] = entry.match(/^--([a-z-]+):\s*(.+)$/) ?? [];
      assert.ok(key && !declared.has(key), `Invalid or duplicate token: ${entry}`);
      declared.add(key);
      if (!isDefault) assert.ok(allowed.has(key), `Not a brand token: ${key}`);
      if (key === 'brand-logo') {
        const match = value.match(logo);
        assert.ok(match, 'Use a local, reviewed brand logo');
        assert.ok((await stat(new URL(match[1].slice(1), root))).isFile());
      } else if (allowed.has(key)) {
        assert.ok(hex.test(value), `Expected a hex color for ${key}`);
      }
      palette.set(key, value);
    }
    for (const [fg, bg] of pairs) {
      assert.ok(palette.has(fg) && palette.has(bg), `${selector}: missing ${fg} or ${bg}`);
      assert.ok(contrast(palette.get(fg), palette.get(bg)) >= 4.5, `${selector}: ${fg}/${bg} must be at least 4.5:1`);
    }
  }
});
