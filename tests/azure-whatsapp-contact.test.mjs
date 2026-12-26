import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createA2aHandler } from '../tools/azure-a2a.mjs';
import { localeFolder, publicLocales } from '../tools/azure-locales.mjs';
import { agentCatalogue, renderAzureHomepage, renderAzureHomepageMarkdown, renderAzureHomepagePreview, renderAzureMinimumPages } from '../tools/azure-minimum-pages.mjs';
import { renderAzureProductMarkdown, renderAzureProductPage, renderAzureProductPages } from '../tools/azure-product-pages.mjs';
import { copy, privacyCopy } from '../tools/azure-site-copy.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const whatsapp = '4512345678';
const link = 'https://wa.me/' + whatsapp;
const labels = Object.fromEntries(publicLocales.map(locale => [locale, copy[locale].whatsapp]));

test('without a number, no page or agent answer mentions WhatsApp', async () => {
  const options = { whatsapp: '' };
  for (const [file, text] of [...await renderAzureMinimumPages(root, undefined, options), ...await renderAzureProductPages(root, undefined, options)])
    assert.doesNotMatch(text, /whatsapp|wa\.me/i, file);
});

test('with a number, the front pages, agents and privacy policy all offer the same WhatsApp address', async () => {
  const pages = await renderAzureMinimumPages(root, undefined, { whatsapp });
  const catalogue = JSON.parse(pages.get('.agent/catalogue.json'));
  for (const locale of publicLocales) {
    const prefix = localeFolder(locale);
    const html = pages.get(prefix + 'index.html');
    assert.equal(html.split(link).length, 2, locale);
    // The button stands between the form button and the email address, and wa.me is not told which page it came from.
    assert.match(html, new RegExp(`<section id="contact"[\\s\\S]+href="/${prefix}contact/"[\\s\\S]+rel="noreferrer" href="${link}">${labels[locale]}</a>[\\s\\S]*?href="mailto:wp@mrsoftware\\.dk"[\\s\\S]*?</section>`));
    assert.ok(pages.get(prefix + 'index.md').includes(`[${labels[locale]}](${link})`), locale);
    assert.equal(catalogue[locale].contact.whatsapp, link);
    assert.equal(catalogue[locale].contact.email, 'wp@mrsoftware.dk');
    const privacy = pages.get(prefix + 'privacy-policy/index.html');
    assert.ok(privacy.includes(privacyCopy[locale].whatsappText), locale);
    assert.match(privacy, /WhatsApp Ireland Limited/);
    // Published homepage text goes through these renderers, so a CMS change keeps the button.
    assert.equal(renderAzureHomepage(locale, snapshot, { whatsapp }), html);
    assert.equal(renderAzureHomepageMarkdown(locale, snapshot, { whatsapp }), pages.get(prefix + 'index.md'));
    assert.deepEqual(agentCatalogue(snapshot, { whatsapp })[locale], catalogue[locale]);
    // The CMS preview shows the button but cannot open it.
    const preview = renderAzureHomepagePreview(locale, snapshot, path => path, { whatsapp });
    assert.ok(preview.includes(labels[locale]) && !preview.includes('wa.me'), locale);
  }
  assert.ok(pages.get('.well-known/agent-skills/mr-software/SKILL.md').includes(link));
});

test('with a number, every product page offers WhatsApp beside both form buttons and names the product', async () => {
  const pages = await renderAzureProductPages(root, undefined, { whatsapp });
  const messages = {
    en: 'Hi, I have a question about Tradey.', da: 'Hej, jeg har et spørgsmål om Tradey.', sv: 'Hej, jag har en fråga om Tradey.',
    nb: 'Hei, jeg har et spørsmål om Tradey.', de: 'Guten Tag, ich habe eine Frage zu Tradey.',
    fi: 'Hei, minulla on kysymys tuotteesta Tradey.', nl: 'Hallo, ik heb een vraag over Tradey.',
  };
  assert.deepEqual(Object.keys(messages), [...publicLocales]);
  for (const locale of publicLocales) for (const name of ['Tradey', 'Producey', 'Shippy', 'Roady']) {
    const id = name.toLowerCase();
    const folder = `${localeFolder(locale)}products/${id}/`;
    const form = `/${localeFolder(locale)}contact/?product=${id}`;
    const url = `${link}?text=${encodeURIComponent(messages[locale].replace('Tradey', name))}`;
    const html = pages.get(folder + 'index.html');
    const rows = html.split('<p class="minimum-hero-actions">').slice(1).map(part => part.split('</p>')[0]);
    assert.equal(rows.length, 2, folder);
    for (const row of rows) assert.ok(row.includes(`href="${form}">`) && row.includes(`rel="noreferrer" href="${url}">${labels[locale]}</a>`), folder);
    assert.equal(html.split('wa.me').length, 3, folder);
    const markdown = pages.get(folder + 'index.md');
    assert.ok(markdown.includes(`(https://mrsoftware.dk${form})\n\n[${labels[locale]}](${url})\n`), folder);
    // Published homepage text goes through these renderers, so a CMS change keeps the button.
    assert.equal(renderAzureProductPage(locale, id, snapshot, { whatsapp }), html);
    assert.equal(renderAzureProductMarkdown(locale, id, snapshot, { whatsapp }), markdown);
  }
});

test('the A2A agent gives the WhatsApp address only when there is one', async () => {
  const ask = async number => {
    const catalogue = agentCatalogue(snapshot, { whatsapp: number });
    const a2a = createA2aHandler({ read: locale => catalogue[locale] });
    const response = await a2a({
      method: 'POST', headers: { 'content-type': 'application/json', 'a2a-version': '1.0' },
      body: Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'SendMessage',
        params: { message: { messageId: 'm1', role: 'ROLE_USER', parts: [{ text: 'Are you on WhatsApp?' }] } } })),
    });
    return (await response.json()).result.message;
  };
  const on = await ask(whatsapp);
  assert.equal(on.metadata.skill, 'contact');
  assert.ok(on.parts[0].text.includes('WhatsApp: ' + link));
  assert.equal(on.parts[1].data.whatsapp, link);
  const off = await ask('');
  assert.equal(off.metadata.skill, 'contact');
  assert.match(off.parts[0].text, /wp@mrsoftware\.dk/);
  assert.doesNotMatch(JSON.stringify(off), /whatsapp/i);
});

test('only a Danish number is accepted, so a typing error or Meta\'s +1 555 number stops the build', async () => {
  for (const number of ['+4512345678', '12345678', '45 12 34 56 78', '451234567', '15554782403']) {
    await assert.rejects(renderAzureMinimumPages(root, undefined, { whatsapp: number }), /45 and eight digits/, number);
    assert.throws(() => renderAzureHomepage('da', snapshot, { whatsapp: number }), /45 and eight digits/, number);
    assert.throws(() => renderAzureProductPage('da', 'tradey', snapshot, { whatsapp: number }), /45 and eight digits/, number);
  }
  // The candidate profile copies finished pages, so it cannot add a number and says so.
  await assert.rejects(packageAzurePublic('/unused', undefined, { whatsapp }), /requires the minimum profile/);
});
