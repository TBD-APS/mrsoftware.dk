import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const container = 'GTM-NXM5QX56';
const loader = `https://www.googletagmanager.com/gtm.js?id=${container}`;
const denied = [
  /does not run an analytics tool/,
  /no analytics cookies/,
  /sætter ikke analysecookies/,
  /kører ikke et analyseværktøj/,
  /egne analysecookies/,
];

test('Google Tag Manager loads only on the public company hostname after Allow', async () => {
  const source = await readFile(new URL('../js/site.js', import.meta.url), 'utf8');
  const start = source.indexOf("var tagChoiceKey = 'mr-software-tag-choice'");
  const end = source.indexOf('var root = document.documentElement');
  assert.ok(start >= 0 && end > start);
  const guard = source.slice(start, end);
  assert.ok(guard.includes(loader));
  assert.ok(guard.includes("location.hostname !== 'mrsoftware.dk' || tagChoice() !== 'allow'"));
  assert.equal(source.split(loader).length - 1, 1);
  const booking = await readFile(new URL('../js/book-demo.js', import.meta.url), 'utf8');
  const gate = booking.indexOf("localStorage.getItem('mr-software-tag-choice') === 'allow'");
  const push = booking.indexOf("event: 'demo_enquiry_submitted'");
  assert.ok(gate >= 0 && push > gate);
});

test('the privacy policy says the container waits until the visitor allows it', async () => {
  const english = await readFile(new URL('../privacy-policy/index.html', import.meta.url), 'utf8');
  const danish = await readFile(new URL('../da/privacy-policy/index.html', import.meta.url), 'utf8');
  assert.match(english, /after you allow it/);
  assert.match(english, /Until then those tags do not run/);
  assert.ok(english.includes(container));
  assert.match(danish, /når du tillader det/);
  assert.match(danish, /Indtil da kører de tags ikke/);
  assert.ok(danish.includes(container));
  for (const [file, html] of [['privacy-policy/index.html', english], ['da/privacy-policy/index.html', danish]]) {
    for (const pattern of denied) assert.equal(pattern.test(html), false, `${file} still matches ${pattern}`);
  }
});
