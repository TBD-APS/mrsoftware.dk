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

const company = 'MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C';
const mail = `<a href="mailto:${contact}">${contact}</a>`;
// The privacy source describes the former website: tags, forms, Cloudflare hosting and the closed foodtrader desk.
// This site has none of them, so only the Saley section comes from the source. Review this text when the site starts to load a script.
const privacyCopy = {
  en: {
    lead: 'This policy covers the public pages on mrsoftware.dk and campaign emails sent by MR software I/S through Saley. The public-site section applies from 17 December 2026.',
    short: 'In short', points: [
      'The public pages load no scripts and set no cookies, and we do not sell your information.',
      'If you email us, we use what you send to answer you.',
      'We send Saley campaign emails with your consent. You can unsubscribe using the link in each campaign email.',
      `You can ask to see, correct or delete what we hold. Write to ${contact}.`,
    ],
    site: 'The public website', siteText: [
      `${company}, Denmark, VAT DK46743091, is the controller for the public pages. Write to ${mail}.`,
      'The public pages load no scripts and set no cookies. If you allowed cookies on an earlier version of the site, they can still be in your browser, and you can delete them there. Microsoft Azure hosts the site in Sweden and may keep a technical connection log, such as the address requested and the time. We do not use that log to recognise a returning visitor, and we do not sell it.',
      'If you email us, we use the name, email address, company, product and message to answer you. The legal basis is Article 6(1)(b) of the General Data Protection Regulation when the message is part of answering your enquiry, and Article 6(1)(f) when we keep it long enough to follow up. We keep it while the enquiry is open and delete it when we no longer need it for that purpose. You can ask for deletion at the address above.',
    ],
    rights: 'Your rights', rightsText: 'You can ask for access, rectification, erasure and restriction, and you can object. You can complain to the Danish Data Protection Agency, Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Home', title: 'Privacy policy',
  },
  da: {
    lead: 'Denne politik gælder de offentlige sider på mrsoftware.dk og de kampagnemails, som MR software I/S sender via Saley. Afsnittet om de offentlige sider gælder fra 17. december 2026.',
    short: 'Kort fortalt', points: [
      'De offentlige sider indlæser ingen scripts og sætter ingen cookies, og vi sælger ikke dine oplysninger.',
      'Hvis du skriver til os, bruger vi det, du sender, til at svare dig.',
      'Vi sender kampagnemails via Saley med dit samtykke. Du kan afmelde dig via linket i hver kampagnemail.',
      `Du kan bede om at se, rette eller slette det, vi har. Skriv til ${contact}.`,
    ],
    site: 'Det offentlige website', siteText: [
      `${company}, Danmark, momsnr. DK46743091, er dataansvarlig for de offentlige sider. Skriv til ${mail}.`,
      'De offentlige sider indlæser ingen scripts og sætter ingen cookies. Hvis du tillod cookies på en tidligere udgave af websitet, kan de stadig ligge i din browser, og du kan slette dem der. Microsoft Azure hoster websitet i Sverige og kan gemme en teknisk forbindelseslog, eksempelvis med den adresse, der blev anmodet om, og tidspunktet. Vi bruger ikke loggen til at genkende tilbagevendende besøgende, og vi sælger den ikke.',
      'Hvis du sender os en e-mail, bruger vi navn, e-mailadresse, virksomhed, produkt og besked til at svare dig. Retsgrundlaget er databeskyttelsesforordningens artikel 6, stk. 1, litra b, når beskeden indgår i besvarelsen af din henvendelse, og artikel 6, stk. 1, litra f, når vi opbevarer den længe nok til at følge op. Vi opbevarer den, mens henvendelsen er åben, og sletter den, når vi ikke længere har brug for den til det formål. Du kan bede om sletning på adressen ovenfor.',
    ],
    rights: 'Dine rettigheder', rightsText: 'Du kan bede om indsigt, berigtigelse, sletning og begrænsning, og du kan gøre indsigelse. Du kan klage til Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Forside', title: 'Privatlivspolitik',
  },
};

function minimumPrivacy(locale, source) {
  const t = privacyCopy[locale];
  const saley = source.match(/<section id="saley-email">[\s\S]*?<\/section>/)?.[0];
  if (!saley || /foodtrader|WhatsApp|Cloudflare|Google|Reddit/i.test(saley)) throw new Error('Review the Saley section of the privacy policy: ' + locale);
  return `<main id="main">
    <div class="page-hero on-dark">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${locale === 'da' ? '/da/' : '/'}">${t.home}</a> · ${t.title}</p>
      <p class="label">${copy[locale].privacy}</p>
      <h1>${t.title}</h1>
      <p class="lead">${t.lead}</p>
      </div>
    </div>
    <div class="page-body page-width">
    <div class="note">
      <p><strong>${t.short}</strong></p>
      <ul>
        ${t.points.map(text => `<li>${text}</li>`).join('\n        ')}
      </ul>
    </div>
    <section>
      <h2>${t.site}</h2>
      ${t.siteText.map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    ${saley}

    <section>
      <h2>${t.rights}</h2>
      <p>${t.rightsText}</p>
    </section>
    </div>
  </main>`;
}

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
      // Preserve legal wording, except in the privacy policy; the retired product in the breadcrumb is still the subject of these pages.
      const main = original
        .replace(/<a href="\/(?:da\/)?foodtrader\/">foodtrader<\/a>/g, 'foodtrader')
        // The separate validation artefact is outside the minimum site.
        .replace(/<section>(?:(?!<\/section>)[\s\S])*?<a href="\/(?:da\/)?sikkerhed-og-dataprivatliv\/saadan-validerer-vi-os-selv\/">[\s\S]*?<\/section>/g, '');
      pages.set(file, page(locale, slug, [c.privacy, c.terms, c.deletion, c.security][i], slug === 'privacy-policy' ? minimumPrivacy(locale, original) : main));
    }
  }
  return pages;
}
