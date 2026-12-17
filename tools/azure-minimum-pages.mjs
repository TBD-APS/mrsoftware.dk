import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const contact = 'wp@mrsoftware.dk'; // The public MR Software address in both current contact pages.
const origin = 'https://mrsoftware.dk';
const legal = ['privacy-policy', 'terms-of-service', 'data-deletion', 'sikkerhed-og-dataprivatliv'];
const copy = {
  en: {
    title: 'Software for orders, inventory and delivery', intro: 'Keep purchasing, stock and shipments in view. Start with the one workflow you want to improve.',
    products: 'Products', cards: [
      ['Tradey', 'Keep purchasing, supplier quotes and purchase orders in one place.'],
      ['Producey', 'Record goods received and keep track of stock.'],
      ['Shippy', 'Keep orders, shipments and tracking updates together.'],
      ['Roady', 'See transport stops and follow delivery progress.'],
    ], price: 'Pricing', offer: 'Price on request. Tell us which workflow you need and we can scope it with you.',
    contact: 'Contact MR Software', alt: 'Dansk', privacy: 'Privacy', terms: 'Terms', deletion: 'Data deletion', security: 'Security &amp; data privacy', skip: 'Skip to content',
    missing: 'Page not found', missingText: 'The link is old, or the address is mistyped.', home: 'Go to the front page',
  },
  da: {
    title: 'Software til ordre, lager og levering', intro: 'Få overblik over indkøb, lager og forsendelser. Start med den arbejdsgang, I helst vil forbedre.',
    products: 'Produkter', cards: [
      ['Tradey', 'Saml indkøb, leverandørtilbud og indkøbsordrer.'],
      ['Producey', 'Registrér lagerindgang, og hold styr på beholdningen.'],
      ['Shippy', 'Saml ordrer, forsendelser og sporingsopdateringer.'],
      ['Roady', 'Se transportstop, og følg leveringen undervejs.'],
    ], price: 'Priser', offer: 'Pris efter aftale. Fortæl os, hvilken arbejdsgang I vil forbedre, så afgrænser vi løsningen sammen.',
    contact: 'Kontakt MR Software', alt: 'English', privacy: 'Privatliv', terms: 'Vilkår', deletion: 'Sletning af data', security: 'Sikkerhed og dataprivatliv', skip: 'Hop til indhold',
    missing: 'Siden findes ikke', missingText: 'Linket er gammelt, eller adressen er skrevet forkert.', home: 'Gå til forsiden',
  },
};

function page(locale, slug, heading, content, { missing = false } = {}) {
  const local = locale === 'da' ? '/da/' : '/';
  const suffix = slug ? slug + '/' : '';
  const c = copy[locale];
  return `<!doctype html>
<html lang="${locale}" data-mr-theme="white" data-mr-buttons="kinds" data-mr-design="v05">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading} | MR Software</title>
${missing ? '' : `  <link rel="canonical" href="${origin + local + suffix}">
  <link rel="alternate" hreflang="en" href="${origin}/${suffix}">
  <link rel="alternate" hreflang="da" href="${origin}/da/${suffix}">
  <link rel="alternate" hreflang="x-default" href="${origin}/${suffix}">
`}  <meta name="theme-color" content="#ffffff">
  <link rel="icon" href="/assets/images/brand/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/site.css">
  <link rel="stylesheet" href="/css/homepage-design-v05.css">
  <link rel="stylesheet" href="/css/azure-minimum.css">
</head>
<body class="minimum-site">
  <a class="skip-link" href="#main">${c.skip}</a>
  <header class="minimum-bar"><a aria-label="MR Software" href="${local}"${slug || missing ? '' : ' aria-current="page"'}><img alt="" width="62" height="31" src="/assets/images/brand/mr-mark.svg"></a>
    <a lang="${locale === 'da' ? 'en' : 'da'}" href="${locale === 'da' ? '/' : '/da/'}${suffix}">${c.alt}</a>
  </header>
  ${content}
  <footer class="minimum-bar minimum-footer"><span>MR Software · Aarhus</span><nav aria-label="${locale === 'da' ? 'Juridisk' : 'Legal'}"><a href="${local}privacy-policy/">${c.privacy}</a><a href="${local}terms-of-service/">${c.terms}</a><a href="${local}data-deletion/">${c.deletion}</a></nav></footer>
</body>
</html>
`;
}

export async function renderAzureMinimumPages(root) {
  const pages = new Map();
  for (const [locale, c] of Object.entries(copy)) {
    const prefix = locale === 'da' ? 'da/' : '';
    pages.set(prefix + 'index.html', page(locale, '', c.title, `<main id="main">
    <section class="minimum-hero"><p class="minimum-eyebrow">MR SOFTWARE</p><h1>${c.title}</h1><p>${c.intro}</p>
      <a class="button button-primary" data-kind="nav" href="mailto:${contact}">${c.contact}</a>
    </section>
    <section id="products" class="minimum-products" aria-labelledby="minimum-products"><h2 id="minimum-products">${c.products}</h2><ul>
      ${c.cards.map(([name, text]) => `<li id="${name.toLowerCase()}"><h3>${name}</h3><p>${text}</p></li>`).join('\n      ')}
    </ul></section>
    <section id="pricing" class="minimum-contact"><h2>${c.price}</h2><p>${c.offer}</p><p><a id="contact" href="mailto:${contact}">${contact}</a></p></section>
  </main>`));
    // An unknown address can come from either language, so the page also says it in the other one.
    const [otherLocale, other, otherHome] = locale === 'da' ? ['en', copy.en, '/'] : ['da', copy.da, '/da/'];
    pages.set(prefix + '404.html', page(locale, '', c.missing, `<main id="main">
    <section class="minimum-hero"><p class="minimum-eyebrow">MR SOFTWARE</p><h1>${c.missing}</h1><p>${c.missingText}</p>
      <a class="button button-primary" data-kind="nav" href="${locale === 'da' ? '/da/' : '/'}">${c.home}</a>
      <p class="minimum-other" lang="${otherLocale}">${other.missing}. <a href="${otherHome}">${other.home}</a></p>
    </section>
  </main>`, { missing: true }));
    for (const [i, slug] of legal.entries()) {
      const file = prefix + slug + '/index.html';
      const source = await readFile(join(root, file), 'utf8');
      const original = source.match(/<main id="main">[\s\S]*?<\/main>/)?.[0];
      if (!original || /<\/?(?:script|iframe|form)\b/i.test(original)) throw new Error('Unsupported legal content: ' + file);
      // Preserve legal wording; the retired product in the breadcrumb is still the subject of these pages.
      const main = original
        .replace(/<a href="\/(?:da\/)?foodtrader\/">foodtrader<\/a>/g, 'foodtrader')
        // The separate validation artefact is outside the minimum site.
        .replace(/<section>(?:(?!<\/section>)[\s\S])*?<a href="\/(?:da\/)?sikkerhed-og-dataprivatliv\/saadan-validerer-vi-os-selv\/">[\s\S]*?<\/section>/g, '');
      pages.set(file, page(locale, slug, [c.privacy, c.terms, c.deletion, c.security][i], main));
    }
  }
  return pages;
}
