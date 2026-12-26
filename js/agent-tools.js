// Read-only tools for an AI agent in the visitor's own browser (WebMCP), on the front page only.
// They read what the page already shows. Nothing is stored, and nothing is sent anywhere.
// Without browser support, registerTools does nothing.
import { registerTools, WebMcpToolError } from './webmcp/index.js';

const text = selector => document.querySelector(selector)?.textContent.trim() ?? '';
// Links point at the canonical page (https://mrsoftware.dk/ or /da/), not at the address the page was opened on.
const page = () => document.querySelector('link[rel="canonical"]')?.href ?? location.href.split(/[?#]/)[0];
// A card's name links to the product's own page; that is the address an agent should give.
const address = item => new URL(item.querySelector('h3 a')?.getAttribute('href') ?? '#' + item.id, page()).href;

// The product cards: <li id="tradey"><h3><a href="/products/tradey/">Tradey</a></h3><p data-home-field="products.tradey">…</p></li>.
function products() {
  return [...document.querySelectorAll('#products li[id]')].map(item => ({
    id: item.id,
    name: item.querySelector('h3')?.textContent.trim() ?? item.id,
    summary: item.querySelector('[data-home-field^="products."]')?.textContent.trim() ?? '',
    url: address(item),
  }));
}

// Each of the two sections has a button to the contact form, and the email address next to it.
const mail = section => document.querySelector(section + ' [data-email] a')?.getAttribute('href') ?? '';
// The WhatsApp button is only on the page when the company offers WhatsApp.
const whatsapp = () => document.querySelector('[data-contact="whatsapp"]')?.getAttribute('href');
const empty = { type: 'object', properties: {}, additionalProperties: false };
const ids = products().map(product => product.id);

if (ids.length) {
  registerTools([
    {
      name: 'list_products',
      description: 'Lists the MR Software products on this page, with a one-line summary and a link to each. The text is in the page language.',
      kind: 'read',
      inputSchema: empty,
      run: () => ({ language: document.documentElement.lang, products: products() }),
    },
    {
      name: 'get_product',
      description: 'Gets one MR Software product from this page: its name, summary and link.',
      kind: 'read',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', enum: ids, description: 'The product, such as ' + ids[0] + '.' } },
        required: ['id'],
        additionalProperties: false,
      },
      run: ({ id }) => {
        const product = products().find(item => item.id === id);
        if (!product) throw new WebMcpToolError('not_found', 'That product is not on this page.');
        return { language: document.documentElement.lang, ...product };
      },
    },
    {
      name: 'get_contact',
      description: 'Gets how to contact MR Software, book a demo and ask for a price, as this page says it.',
      kind: 'read',
      inputSchema: empty,
      run: () => ({
        language: document.documentElement.lang,
        email: mail('#contact').replace(/^mailto:/, '').split('?')[0],
        ...(whatsapp() ? { whatsapp: whatsapp() } : {}),
        contact: text('[data-home-field="contact.intro"]'),
        demo: text('[data-home-field="demo.intro"]'),
        demoLink: mail('#demo'),
        pricing: text('[data-home-field="pricing.intro"]'),
      }),
    },
  ]);
}
