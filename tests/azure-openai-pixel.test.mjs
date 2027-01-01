import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { renderAzureContactPages } from '../tools/azure-contact-page.mjs';
import { publicLocales, localeFolder } from '../tools/azure-locales.mjs';
import { openAiAds, renderAzureMinimumPages } from '../tools/azure-minimum-pages.mjs';
import { renderAzureProductPages } from '../tools/azure-product-pages.mjs';
import { minimumContentSecurityPolicy, openAiContentSecurityPolicy } from '../tools/azure-public-origin.mjs';
import { openAiCopy, privacyCopy } from '../tools/azure-site-copy.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const pages = async options => new Map([
  ...await renderAzureMinimumPages(root, undefined, options), ...await renderAzureProductPages(root, undefined, options), ...renderAzureContactPages(options),
]);
const outside = page => page.slice(0, page.indexOf('<dialog')) + page.slice(page.indexOf('</dialog>'));

test('the OpenAI pixel is off, and then no page and no policy names OpenAI', async () => {
  assert.equal(openAiAds, false);
  for (const options of [undefined, { openAi: false }])
    for (const [file, text] of await pages(options)) assert.doesNotMatch(text, /openai|chatgpt/i, file);
  assert.doesNotMatch(minimumContentSecurityPolicy, /openai/);
});

test('with the OpenAI pixel on, every question and policy names OpenAI, and nothing else on the pages changes', async () => {
  const [off, on] = [await pages(), await pages({ openAi: true })];
  assert.deepEqual([...on.keys()], [...off.keys()]);
  for (const [file, text] of on) {
    if (!file.endsWith('.html')) {
      assert.equal(text, off.get(file), file);
      continue;
    }
    assert.match(text, /<dialog class="minimum-consent" id="consent" data-openai-pixel aria-label=/, file);
    const question = text.slice(text.indexOf('<dialog'), text.indexOf('</dialog>'));
    assert.match(question, /OpenAI.*ChatGPT/s, file);
    if (!file.endsWith('privacy-policy/index.html')) assert.equal(outside(text), outside(off.get(file)), file);
  }
  for (const locale of publicLocales) {
    const file = localeFolder(locale) + 'privacy-policy/index.html';
    const [t, o] = [privacyCopy[locale], openAiCopy[locale]];
    const paragraphs = text => [...text.slice(text.indexOf('<section id="cookies"')).split('</section>')[0].matchAll(/<p>(.*?)<\/p>/g)].map(match => match[1]);
    // The two paragraphs about the pixel stand after the one about Meta, and the refusal is the last one.
    assert.deepEqual(paragraphs(on.get(file)), [...t.cookiesText.slice(0, 2), o.pixel, o.shop, ...t.cookiesText.slice(2, -1), o.refusal], locale);
    assert.match(t.cookiesText[1], /Meta/, locale);
    // What the two versions say instead of each other names the same companies and choices, with OpenAI added.
    for (const [before, after] of [[t.points[0], o.point], [t.cookiesText.at(-1), o.refusal]]) {
      assert.match(after, /OpenAI/, locale);
      assert.doesNotMatch(before, /OpenAI/, locale);
      assert.equal(after.split('. ').length, before.split('. ').length, locale);
    }
    assert.ok(on.get(file).includes(`<li>${o.point}</li>`) && !on.get(file).includes(`<li>${t.points[0]}</li>`), locale);
    // With those four texts put back, the rest of the page is the same too.
    const restored = on.get(file).replace(`<p>${o.pixel}</p>\n      <p>${o.shop}</p>\n      `, '')
      .replace(o.point, () => t.points[0]).replace(o.refusal, () => t.cookiesText.at(-1));
    assert.equal(outside(restored), outside(off.get(file)), locale);
  }
});

test('with the OpenAI pixel on, the policy lets in its loader and its reports only, and closes the setting it reads', async () => {
  const sources = policy => Object.fromEntries(policy.split('; ').map(part => part.split(' ')).map(([name, ...hosts]) => [name, hosts]));
  const [off, on] = [sources(minimumContentSecurityPolicy), sources(openAiContentSecurityPolicy)];
  const added = Object.fromEntries(Object.keys(on).map(name => [name, on[name].filter(host => !off[name].includes(host))]).filter(([, hosts]) => hosts.length));
  assert.deepEqual(added, { 'script-src': ['https://bzrcdn.openai.com'], 'img-src': ['https://bzr.openai.com'], 'connect-src': ['https://bzr.openai.com'] });
  for (const name of Object.keys(off)) assert.deepEqual(on[name].filter(host => off[name].includes(host)), off[name], name);
  // A visitor who accepted ads only gets the same three through js/consent.js, and one who accepted statistics only none.
  const script = await readFile(new URL('../js/consent.js', import.meta.url), 'utf8');
  const [, statistics, marketing] = script.match(/const locks = \{\n  statistics: "([^"]+)",\n  marketing: `([^`]+)`,\n\};/);
  const ads = sources(marketing.replaceAll(/\$\{openAi \? '([^']+)' : ''\}/g, '$1'));
  for (const [name, hosts] of Object.entries(added)) assert.deepEqual(ads[name].filter(host => /openai/.test(host)), hosts, name);
  assert.doesNotMatch(statistics, /openai/);
});

test('only the minimum site can have the OpenAI pixel', async () => {
  await assert.rejects(packageAzurePublic('/nowhere', undefined, { profile: 'candidate', openAi: true }), /requires the minimum profile/);
});
