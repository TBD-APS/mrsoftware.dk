import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const container = 'GTM-N6K5694F';
const loader = `https://www.googletagmanager.com/gtm.js?id=${container}`;
const denied = [
  /does not run an analytics tool/,
  /no analytics cookies/,
  /sætter ikke analysecookies/,
  /kører ikke et analyseværktøj/,
  /egne analysecookies/,
];

test('Google Tag Manager loads only on the public company hostname', async () => {
  const source = await readFile(new URL('../js/site.js', import.meta.url), 'utf8');
  const start = source.indexOf("if (location.hostname === 'mrsoftware.dk')");
  const end = source.indexOf('var root = document.documentElement');
  assert.ok(start >= 0 && end > start);
  const guard = source.slice(start, end);
  assert.ok(guard.includes(loader));
  assert.equal(source.split(loader).length - 1, 1);
});

test('the privacy policy names the container and drops the no-analytics claim', async () => {
  for (const file of ['../privacy-policy/index.html', '../da/privacy-policy/index.html']) {
    const html = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.ok(html.includes(container), file);
    for (const pattern of denied) assert.equal(pattern.test(html), false, `${file} still matches ${pattern}`);
  }
});
