import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import { mediaElement, mediaMark, mediaPlace, mediaPlaceStyle } from '../cms/site-media-slots.mjs';
import {
  cmsLegacyLocales, defaultLocale, localeFolder, localeHome, localeNames, localeUrl, ogLocales, publicLocales,
} from './azure-locales.mjs';
import {
  copy, demoSubject, descriptions, heroAlt, motionSteps, openAiCopy, privacyCopy, proofAlt, readyAlt, receivedAlt, teamCopy, transitAlt, shipmentExample,
} from './azure-site-copy.mjs';
import { securityMain } from './azure-security-copy.mjs';
import bundledHome from './azure-homepage-content.json' with { type: 'json' };

export const contact = 'wp@mrsoftware.dk'; // The public MR Software address on every contact page.
// The company's Danish WhatsApp number, written as 45 and eight digits. While it is empty, WhatsApp is not offered:
// no button, no agent answer and no privacy text. When you set it, also move the date in every privacy lead in azure-site-copy.mjs.
export const whatsappNumber = '';
// OpenAI's Measurement Pixel for our ads in ChatGPT (js/consent.js). While it is off, no page names OpenAI, asks about it,
// loads anything from it or lets its hosts in. docs/azure-public-origin.md (Ads in ChatGPT) says what must be in place first.
export const openAiAds = false;
export const origin = 'https://mrsoftware.dk';

// A wrong number stops the build instead of sending a visitor to a stranger.
// WhatsApp puts the text in the visitor's message field, where they can change it before they send it.
export function whatsappLink(number, text = '') {
  if (!number) return '';
  if (!/^45\d{8}$/.test(number)) throw new Error('Write the WhatsApp number as 45 and eight digits');
  return 'https://wa.me/' + number + (text && '?text=' + encodeURIComponent(text));
}
export const whatsappButton = (locale, link, preview = false) =>
  `<a class="button" data-kind="nav" data-variant="outline" data-contact="whatsapp" rel="noreferrer"${navigationHref(link, preview)}>${copy[locale].whatsapp}</a>`;

export const publicHomeFile = 'tools/azure-homepage-content.json';
const legal = ['privacy-policy', 'sikkerhed-og-dataprivatliv'];

const productIds = ['tradey', 'producey', 'shippy', 'roady'];
export const agentProductIds = productIds;
export const productNames = { tradey: 'Tradey', producey: 'Producey', shippy: 'Shippy', roady: 'Roady' };
const homeFields = Map.groupBy(homepageFields, spec => spec.module);
const homeFieldIds = new Map(homepageFields.map(spec => [spec.module + '.' + spec.key, spec.id]));

// Structured data (schema.org JSON-LD), written into the HTML by the server. It states only facts that the public
// pages show. The browser never runs it, so the script policy and the privacy policy's list of scripts are unchanged.
export const organizationId = origin + '/#organization';
const organization = {
  '@type': 'Organization', '@id': organizationId, name: 'MR Software', legalName: 'MR software I/S', url: origin + '/',
  logo: origin + '/assets/images/brand/mr-mark.svg', email: contact, vatID: 'DK46743091',
  address: {
    '@type': 'PostalAddress', streetAddress: 'Ceresbyen 66, st. 1.', postalCode: '8000', addressLocality: 'Aarhus C', addressCountry: 'DK',
  },
};
const website = {
  '@type': 'WebSite', '@id': origin + '/#website', name: 'MR Software', url: origin + '/', inLanguage: [...publicLocales],
  publisher: { '@id': organizationId },
};
// The trail a page shows above its heading: the front page, then the page itself.
export const breadcrumbs = (locale, name, url) => ({
  '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: privacyCopy[locale].home, item: origin + localeHome(locale) },
    { '@type': 'ListItem', position: 2, name, item: url },
  ],
});
// The front page script folds the four products into one chooser and adds the order example. It holds the first paint,
// so a link to a section further down lands on a page that stays still. The heading font and the script's own two
// imports load early for the same reason. A browser that does not know blocking="render" paints first, then folds.
const homepageScript = `  <link rel="preload" href="/assets/fonts/space-grotesk.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="modulepreload" href="/js/shipment-hero.js">
  <link rel="modulepreload" href="/js/shipment-route.js">
  <script type="module" blocking="render" src="/js/homepage.js"></script>
`;
// "<" is escaped, so no text can close the script element.
const structuredData = graph => `  <script type="application/ld+json">${
  JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')}</script>\n`;

export const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
// Content is plain text in Markdown too: no emphasis, link syntax, HTML, heading or list can come from it.
// A bare address in the text stays as written, as on the HTML page; a GFM reader may still show it as a link.
export const escapeMarkdown = text => text.replace(/\s+/g, ' ').trim()
  .replace(/[\\`*_[\]<>&~]/g, '\\$&')
  .replace(/^(?:#|[-+](?=\s))/, '\\$&')
  .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');

const escapeAttribute = text => escapeText(text).replaceAll('"', '&quot;');

function exactKeys(value, keys, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    throw new Error('Unsupported homepage content at ' + path);
  }
}

function validateLocaleModules(locale, modules) {
  exactKeys(modules, [...homeFields.keys()], locale);
  for (const [module, fields] of homeFields) {
    exactKeys(modules[module], fields.map(spec => spec.key), locale + '.' + module);
    for (const {key: field, maxLength: max} of fields) {
      const value = modules[module][field];
      if (typeof value !== 'string' || !value.trim() || value.length > max) {
        throw new Error('Invalid homepage text at ' + [locale, module, field].join('.'));
      }
    }
  }
}

// The public renderer accepts a complete snapshot for every public language.
export function validateAzureHomepageContent(snapshot) {
  exactKeys(snapshot, ['version', 'locales'], 'root');
  if (snapshot.version !== 1) throw new Error('Unsupported homepage content version');
  exactKeys(snapshot.locales, [...publicLocales], 'locales');
  for (const [locale, modules] of Object.entries(snapshot.locales)) validateLocaleModules(locale, modules);
  return snapshot.locales;
}

// Existing published CMS snapshots still carry only da and en. Keep serving those two
// languages from the snapshot, and fill the new languages from the bundled seed until
// a complete seven-language snapshot is published.
export function completeAzureHomepageContent(snapshot) {
  exactKeys(snapshot, ['version', 'locales'], 'root');
  if (snapshot.version !== 1) throw new Error('Unsupported homepage content version');
  const keys = Object.keys(snapshot.locales ?? {});
  if (keys.length === publicLocales.length) return validateAzureHomepageContent(snapshot);
  if (keys.length === cmsLegacyLocales.length && cmsLegacyLocales.every(locale => Object.hasOwn(snapshot.locales, locale))) {
    for (const locale of cmsLegacyLocales) validateLocaleModules(locale, snapshot.locales[locale]);
    const locales = { ...bundledHome.locales, da: snapshot.locales.da, en: snapshot.locales.en };
    return validateAzureHomepageContent({ version: 1, locales });
  }
  throw new Error('Unsupported homepage content at locales');
}

export function navigationHref(href, preview) {
  return preview ? '' : ` href="${href}"`;
}

// Decorative flags sit beside the language name. They are inline SVG, so the page still loads no extra image or script.
const localeFlags = {
  en: '<svg class="minimum-flag" viewBox="0 0 60 30" aria-hidden="true" focusable="false"><rect width="60" height="30" fill="#012169"/><path d="M0 0 60 30M60 0 0 30" stroke="#fff" stroke-width="6"/><path d="M0 0 60 30M60 0 0 30" stroke="#C8102E" stroke-width="2"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  da: '<svg class="minimum-flag" viewBox="0 0 37 28" aria-hidden="true" focusable="false"><rect width="37" height="28" fill="#C8102E"/><rect x="12" width="4" height="28" fill="#fff"/><rect y="12" width="37" height="4" fill="#fff"/></svg>',
  sv: '<svg class="minimum-flag" viewBox="0 0 16 10" aria-hidden="true" focusable="false"><rect width="16" height="10" fill="#006AA7"/><rect x="5" width="2" height="10" fill="#FECC00"/><rect y="4" width="16" height="2" fill="#FECC00"/></svg>',
  nb: '<svg class="minimum-flag" viewBox="0 0 22 16" aria-hidden="true" focusable="false"><rect width="22" height="16" fill="#BA0C2F"/><rect x="6" width="4" height="16" fill="#fff"/><rect y="6" width="22" height="4" fill="#fff"/><rect x="7" width="2" height="16" fill="#00205B"/><rect y="7" width="22" height="2" fill="#00205B"/></svg>',
  de: '<svg class="minimum-flag" viewBox="0 0 5 3" aria-hidden="true" focusable="false"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#D00"/><rect y="2" width="5" height="1" fill="#FFCE00"/></svg>',
  fi: '<svg class="minimum-flag" viewBox="0 0 18 11" aria-hidden="true" focusable="false"><rect width="18" height="11" fill="#fff"/><rect x="5" width="3" height="11" fill="#003580"/><rect y="4" width="18" height="3" fill="#003580"/></svg>',
  nl: '<svg class="minimum-flag" viewBox="0 0 9 6" aria-hidden="true" focusable="false"><rect width="9" height="2" fill="#AE1C28"/><rect y="2" width="9" height="2" fill="#fff"/><rect y="4" width="9" height="2" fill="#21468B"/></svg>',
};

function languageSwitch(locale, suffix, preview, missing = false) {
  const current = localeNames[locale];
  const items = publicLocales.map(code => {
    const href = localeUrl(code, suffix);
    const currentAttr = !missing && code === locale ? ' aria-current="true"' : '';
    const alternate = missing ? '' : ` hreflang="${code}"`;
    return `<li><a lang="${code}"${alternate}${navigationHref(href, preview)}${currentAttr}>${localeFlags[code]}${localeNames[code]}</a></li>`;
  }).join('');
  return `<details class="minimum-languages">
      <summary>${localeFlags[locale]}${copy[locale].language}: ${current}</summary>
      <ul>${items}</ul>
    </details>`;
}


// The short titles and bullets around the pictures. A visitor sees a picture or a film only when a real one is
// approved, never an empty frame. cms/site-media-slots.mjs lists every place, and the CMS preview shows the empty ones.
const journeyCopy = {
  en: {
    orderLink: 'Track an example order on the map',
    heroBullets: ['Gather offers and documents in one place', 'See what is in stock', 'Follow the goods all the way'],
    productTitles: { tradey: 'Offers and buying', producey: 'Stock in the factory', shippy: 'Freight with the customer', roady: 'Delivery to the store' },
    productBullets: {
      tradey: ['Gather supplier offers', 'See the margin before you buy'],
      producey: ['Record goods that arrive', 'See where the goods are'],
      shippy: ['Share the order with the forwarder', 'See what has been delivered'],
      roady: ['See planned stops', 'Count the goods when they arrive'],
    },
    underwayTitle: 'See the goods on the way',
    underwayBullets: ['The order leaves', 'The status follows', 'The receipt is recorded'],
    arrivedTitle: 'The goods have arrived',
    arrivedBullets: ['Count what arrived', 'Write down what is missing', 'Keep the photo with the job'],
    startTitle: 'How you get started',
    startBullets: ['Tell us what you want under control', 'We start with one product', 'Price on request'],
  },
  da: {
    orderLink: 'Følg en eksempelordre på kortet',
    heroBullets: ['Saml tilbud og bilag ét sted', 'Se hvad der er på lager', 'Følg varen hele vejen'],
    productTitles: { tradey: 'Tilbud og indkøb', producey: 'Lager på fabrikken', shippy: 'Fragt med kunden', roady: 'Levering til butikken' },
    productBullets: {
      tradey: ['Saml leverandørtilbud', 'Se avancen før I køber'],
      producey: ['Registrér varer der kommer ind', 'Se hvor varen ligger'],
      shippy: ['Del ordren med speditøren', 'Se hvad der er leveret'],
      roady: ['Se planlagte stop', 'Tæl varerne når de kommer'],
    },
    underwayTitle: 'Se varen undervejs',
    underwayBullets: ['Ordren går afsted', 'Status følger med', 'Modtagelsen bliver registreret'],
    arrivedTitle: 'Varen er fremme',
    arrivedBullets: ['Tæl det der er kommet', 'Skriv hvis noget mangler', 'Gem billedet på sagen'],
    startTitle: 'Sådan kommer I i gang',
    startBullets: ['Fortæl hvad I vil have styr på', 'Vi starter med ét produkt', 'Pris efter aftale'],
  },
  sv: {
    orderLink: 'Följ en exempelorder på kartan',
    heroBullets: ['Samla offerter och underlag på ett ställe', 'Se vad som finns i lager', 'Följ varan hela vägen'],
    productTitles: { tradey: 'Offerter och inköp', producey: 'Lager i fabriken', shippy: 'Frakt med kunden', roady: 'Leverans till butiken' },
    productBullets: {
      tradey: ['Samla leverantörsofferter', 'Se marginalen innan ni köper'],
      producey: ['Registrera varor som kommer in', 'Se var varan ligger'],
      shippy: ['Dela ordern med speditören', 'Se vad som har levererats'],
      roady: ['Se planerade stopp', 'Räkna varorna när de kommer'],
    },
    underwayTitle: 'Se varan på väg',
    underwayBullets: ['Ordern går iväg', 'Status följer med', 'Mottagningen registreras'],
    arrivedTitle: 'Varan har kommit fram',
    arrivedBullets: ['Räkna det som kommit', 'Skriv om något saknas', 'Spara bilden på ärendet'],
    startTitle: 'Så kommer ni igång',
    startBullets: ['Berätta vad ni vill ha koll på', 'Vi börjar med en produkt', 'Pris efter överenskommelse'],
  },
  nb: {
    orderLink: 'Følg en eksempelordre på kartet',
    heroBullets: ['Samle tilbud og bilag på ett sted', 'Se hva som er på lager', 'Følg varen hele veien'],
    productTitles: { tradey: 'Tilbud og innkjøp', producey: 'Lager på fabrikken', shippy: 'Frakt med kunden', roady: 'Levering til butikken' },
    productBullets: {
      tradey: ['Samle leverandørtilbud', 'Se marginen før dere kjøper'],
      producey: ['Registrer varer som kommer inn', 'Se hvor varen ligger'],
      shippy: ['Del ordren med speditøren', 'Se hva som er levert'],
      roady: ['Se planlagte stopp', 'Tell varene når de kommer'],
    },
    underwayTitle: 'Se varen underveis',
    underwayBullets: ['Ordren går av gårde', 'Status følger med', 'Mottaket blir registrert'],
    arrivedTitle: 'Varen er fremme',
    arrivedBullets: ['Tell det som er kommet', 'Skriv hvis noe mangler', 'Lagre bildet på saken'],
    startTitle: 'Slik kommer dere i gang',
    startBullets: ['Fortell hva dere vil ha styr på', 'Vi starter med ett produkt', 'Pris etter avtale'],
  },
  de: {
    orderLink: 'Eine Beispielbestellung auf der Karte verfolgen',
    heroBullets: ['Angebote und Belege an einem Ort sammeln', 'Sehen, was auf Lager ist', 'Die Ware den ganzen Weg verfolgen'],
    productTitles: { tradey: 'Angebote und Einkauf', producey: 'Lager in der Fabrik', shippy: 'Fracht mit dem Kunden', roady: 'Lieferung an den Laden' },
    productBullets: {
      tradey: ['Lieferantenangebote sammeln', 'Die Marge vor dem Kauf sehen'],
      producey: ['Eingehende Waren erfassen', 'Sehen, wo die Ware liegt'],
      shippy: ['Die Bestellung mit dem Spediteur teilen', 'Sehen, was geliefert wurde'],
      roady: ['Geplante Stopps sehen', 'Die Ware zählen, wenn sie ankommt'],
    },
    underwayTitle: 'Die Ware unterwegs sehen',
    underwayBullets: ['Die Bestellung geht raus', 'Der Status folgt', 'Der Empfang wird erfasst'],
    arrivedTitle: 'Die Ware ist angekommen',
    arrivedBullets: ['Zählen, was angekommen ist', 'Aufschreiben, was fehlt', 'Das Foto beim Vorgang behalten'],
    startTitle: 'So starten Sie',
    startBullets: ['Sagen Sie uns, was Sie im Griff haben wollen', 'Wir beginnen mit einem Produkt', 'Preis auf Anfrage'],
  },
  fi: {
    orderLink: 'Seuraa esimerkkitilausta kartalla',
    heroBullets: ['Kokoa tarjoukset ja asiakirjat yhteen paikkaan', 'Näe, mitä on varastossa', 'Seuraa tavaraa koko matkan'],
    productTitles: { tradey: 'Tarjoukset ja ostot', producey: 'Varasto tehtaalla', shippy: 'Rahti asiakkaan kanssa', roady: 'Toimitus myymälään' },
    productBullets: {
      tradey: ['Kokoa toimittajien tarjoukset', 'Näe kate ennen ostoa'],
      producey: ['Kirjaa saapuvat tavarat', 'Näe, missä tavara on'],
      shippy: ['Jaa tilaus huolitsijan kanssa', 'Näe, mitä on toimitettu'],
      roady: ['Näe suunnitellut pysähdykset', 'Laske tavarat, kun ne saapuvat'],
    },
    underwayTitle: 'Näe tavara matkalla',
    underwayBullets: ['Tilaus lähtee', 'Tila seuraa mukana', 'Vastaanotto kirjataan'],
    arrivedTitle: 'Tavara on perillä',
    arrivedBullets: ['Laske saapunut', 'Kirjaa, jos jotain puuttuu', 'Säilytä kuva tehtävän yhteydessä'],
    startTitle: 'Näin pääsette alkuun',
    startBullets: ['Kerro, mitä haluatte hallita', 'Aloitamme yhdellä tuotteella', 'Hinta pyynnöstä'],
  },
  nl: {
    orderLink: 'Volg een voorbeeldbestelling op de kaart',
    heroBullets: ['Verzamel offertes en documenten op één plek', 'Zie wat er op voorraad is', 'Volg de goederen de hele weg'],
    productTitles: { tradey: 'Offertes en inkoop', producey: 'Voorraad in de fabriek', shippy: 'Vracht met de klant', roady: 'Levering aan de winkel' },
    productBullets: {
      tradey: ['Verzamel leveranciersoffertes', 'Zie de marge voordat je koopt'],
      producey: ['Leg goederen vast die binnenkomen', 'Zie waar de goederen liggen'],
      shippy: ['Deel de order met de expediteur', 'Zie wat er is geleverd'],
      roady: ['Zie geplande stops', 'Tel de goederen wanneer ze aankomen'],
    },
    underwayTitle: 'Zie de goederen onderweg',
    underwayBullets: ['De order vertrekt', 'De status volgt', 'De ontvangst wordt vastgelegd'],
    arrivedTitle: 'De goederen zijn aangekomen',
    arrivedBullets: ['Tel wat er is aangekomen', 'Schrijf op wat ontbreekt', 'Bewaar de foto bij de klus'],
    startTitle: 'Zo begin je',
    startBullets: ['Vertel wat je onder controle wilt hebben', 'We beginnen met één product', 'Prijs op aanvraag'],
  },
};

const bullets = items => `<ul class="minimum-bullets">${items.map(item => `<li>${escapeText(item)}</li>`).join('')}</ul>`;

// media holds what the owner has published for each place. It takes the place of the picture in the image, or fills an empty one.
function renderHome(locale, modules, { preview = false, livePreview = false, asset = path => path, whatsapp = '', media = {} } = {}) {
  const shown = (id, bundled) => (media[id] ? mediaElement(id, media[id], { locale }) : bundled);
  const local = localeHome(locale);
  const field = (module, key) => escapeText(modules[module][key]);
  const previewRef = (module, key) => livePreview ? ` data-cms-id="${homeFieldIds.get(module + '.' + key)}"` : '';
  const editable = (tag, module, key, attrs = '') =>
    `<${tag}${attrs} data-home-field="${module}.${key}" data-cms-id="${homeFieldIds.get(module + '.' + key)}">${field(module, key)}</${tag}>`;
  const section = (module, styles, body, aliases = []) =>
    `<section id="${module}" class="${styles}" data-home-module="${module}" data-mr-delight="stagger" aria-labelledby="home-${module}-title">
      ${aliases.map(id => `<span id="${id}" class="minimum-anchor" aria-hidden="true"></span>`).join('')}
      ${editable('h2', module, 'title', ` id="home-${module}-title"`)}
      ${body}
    </section>`;
  const action = (module, href) => editable('a', module, 'cta', ` class="button button-primary" data-kind="nav" data-mr-delight="press"${navigationHref(href, preview)}`);
  // The form comes first; the address stays for people, and for the agent tools, that prefer email.
  const email = subject => `<p data-email>${copy[locale].orEmail} <a${navigationHref('mailto:' + contact + (subject ? '?subject=' + encodeURIComponent(subject) : ''), preview)}>${contact}</a></p>`;
  const form = action('contact', local + 'contact/');
  const contactActions = whatsapp ? `<p class="minimum-hero-actions">
        ${form}
        ${whatsappButton(locale, whatsapp, preview)}
      </p>` : form;
  const team = teamCopy[locale];
  const nav = `<nav class="minimum-nav" aria-label="${copy[locale].nav}">
    <details class="minimum-products-menu">
      <summary${previewRef('products', 'title')}>${field('products', 'title')}</summary>
      <ul>${productIds.map(id => `<li><a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a></li>`).join('')}
        <li><a${navigationHref(local + '#products', preview)}>${copy[locale].allProducts}</a></li></ul>
    </details>
    <a${navigationHref(local + '#holdet', preview)}>${team.title}</a>
    <a${navigationHref(local + '#contact', preview)}${previewRef('contact', 'title')}>${field('contact', 'title')}</a>
  </nav>`;
  const story = journeyCopy[locale];
  const example = shipmentExample[locale];
  const title = field('hero', 'title');
  // Only the bundled headline has a known line break. Arbitrary CMS titles stay escaped plain text.
  const heading = title === escapeText(bundledHome.locales[locale].hero.title) && title.endsWith(example.em)
    ? title.slice(0, -example.em.length) + '<em>' + escapeText(example.em) + '</em>' : title;
  const shortcuts = productIds.map(id => `<a${navigationHref('#' + id, preview)}><strong>${productNames[id]}</strong><span>${escapeText(story.productTitles[id])}</span></a>`).join('');
  const cards = productIds.map(id => `<li id="${id}" class="minimum-product-card" data-mr-delight="spotlight reveal">${shown('home-' + id, mediaPlace('home-' + id, preview))}
      <h3><a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a></h3>
      <strong class="minimum-card-title">${escapeText(story.productTitles[id])}</strong>
      ${editable('p', 'products', id)}
      ${bullets(story.productBullets[id])}</li>`).join('\n');
  const proof = ['before', 'after'].map(key =>
    `<div>${editable('h3', 'proof', key + 'Label')}${editable('p', 'proof', key)}</div>`).join('');
  const people = team.people.map(([name, role, photo]) => `<li>${shown('home-' + name.toLowerCase(), photo
    ? `<img${mediaMark('home-' + name.toLowerCase(), preview)} src="${asset(photo)}" width="768" height="1024" alt="${name}" loading="lazy" decoding="async">`
    : mediaPlace('home-' + name.toLowerCase(), preview))}<strong>${name}</strong><span>${role}</span></li>`).join('');
  // A phone gets the narrower file. The pictures are below the first screen, so they load when the visitor gets near.
  const journeyPicture = (place, name, alt) => shown(place, `<picture class="minimum-follow-picture">
            <source media="(max-width: 39rem)" srcset="${asset(`/assets/images/stories/shipment/${name}-mobile.webp`)}">
            <img class="minimum-journey-image"${mediaMark(place, preview)} src="${asset(`/assets/images/stories/shipment/${name}.webp`)}" width="2240" height="1260" alt="${alt}" loading="lazy" decoding="async">
          </picture>`);
  // Follow the parcel: the same carton with the red strap, from packed to handed over. css/azure-minimum.css pins the
  // four pictures and lets the scroll change them. Without that they stand beside each other, with the same words.
  const steps = [['home-ready', 'ready', readyAlt], ['home-underway', 'transit', transitAlt], ['home-ramp', 'ramp', heroAlt]].map(([place, name, alt], index) =>
    `<li class="minimum-follow-scene">
          ${journeyPicture(place, name, alt[locale])}
          <p class="minimum-follow-line">${escapeText(story.underwayBullets[index])}</p>
        </li>`).join('\n        ');
  return { nav, main: `<main id="main">
    <section id="hero" class="minimum-hero minimum-hero-stage" data-home-module="hero"
      ${preview ? '' : `data-example="${escapeAttribute(JSON.stringify(example))}"`} aria-labelledby="home-hero-title">
      <div class="minimum-hero-copy">
        <p class="journey-kicker">${escapeText(example.sector)}</p>
        <h1 id="home-hero-title" data-home-field="hero.title" data-cms-id="${homeFieldIds.get('hero.title')}">${heading}</h1>
        ${editable('p', 'hero', 'intro')}
        <p class="minimum-hero-actions">
          <a class="button button-primary" data-kind="nav" data-mr-delight="press"${navigationHref(whatsapp ? '#contact' : local + 'contact/', preview)}${previewRef('contact', 'cta')}>${field('contact', 'cta')}</a>
          <a class="button" data-kind="nav" data-mr-delight="press" data-variant="outline"${navigationHref('#products', preview)}${previewRef('products', 'title')}>${field('products', 'title')}</a>
        </p>
      </div>
      ${shown('home-hero', `<picture>
        <source media="(max-width: 47.5rem)" srcset="${asset('/assets/images/stories/shipment/received-mobile.webp')}">
        <img${mediaMark('home-hero', preview)} src="${asset('/assets/images/stories/shipment/received.webp')}" width="2240" height="1260" alt="${receivedAlt[locale]}" fetchpriority="high">
      </picture>`)}
      <nav class="journey-shortcuts" aria-label="${field('products', 'title')}">${shortcuts}</nav>
    </section>
    ${section('products', 'minimum-products', `<div class="journey-picker">
      <div><h3>${escapeText(example.choose)}</h3>${bullets(story.heroBullets)}</div>
      <ul class="journey-cards">${cards}</ul>
    </div>
      <a class="button" data-kind="nav" data-variant="outline"${navigationHref(local + 'products/shippy/#order-map', preview)}>${escapeText(story.orderLink)}</a>`, ['solutions', 'produkter'])}
    <div class="minimum-journeys">
      <div class="minimum-follow">
      <section id="undervejs" class="minimum-journey" aria-labelledby="home-undervejs-title">
        <h2 id="home-undervejs-title">${escapeText(story.underwayTitle)}</h2>
        <ol class="minimum-follow-steps">
        ${steps}
        </ol>
      </section>
      <section id="fremme" class="minimum-journey minimum-follow-scene" aria-labelledby="home-fremme-title">
          ${journeyPicture('home-arrived', 'received', receivedAlt[locale])}
        <div class="minimum-follow-end">
          <h2 id="home-fremme-title">${escapeText(story.arrivedTitle)}</h2>
          ${bullets(story.arrivedBullets)}
        </div>
      </section>
      </div>
    </div>
    ${section('demo', 'minimum-contact', `${shown('home-demo', mediaPlace('home-demo', preview))}${editable('p', 'demo', 'intro')}
      ${action('demo', local + 'contact/?product=roady')}
      ${email(demoSubject[locale])}`, ['mini-demo'])}
    ${section('proof', 'minimum-contact', `${editable('p', 'proof', 'kicker', ' class="minimum-eyebrow"')}
      ${shown('home-proof', `<img class="minimum-proof-image"${mediaMark('home-proof', preview)} src="${asset('/assets/images/stories/workslip/sagsdetaljer.webp')}" width="1398" height="764" alt="${proofAlt[locale]}" loading="lazy" decoding="async">`)}
      <div class="minimum-proof">${proof}</div>`, ['results'])}
    <section id="holdet" class="minimum-team" data-mr-delight="stagger" aria-labelledby="home-team-title">
      <h2 id="home-team-title">${team.title}</h2>
      <ul>${people}</ul>
    </section>
    <section id="start" class="minimum-journey" data-mr-delight="stagger" aria-labelledby="home-start-title">${shown('home-start', mediaPlace('home-start', preview))}
      <h2 id="home-start-title">${escapeText(story.startTitle)}</h2>
      ${bullets(story.startBullets)}
    </section>
    ${section('pricing', 'minimum-contact', editable('p', 'pricing', 'intro'))}
    ${section('contact', 'minimum-contact', `${editable('p', 'contact', 'intro')}${contactActions}
      ${email()}`, ['kontakt'])}
  </main>` };
}

// The front page as Markdown for agents that ask for it: the same text, sections and links as the page.
function renderHomeMarkdown(locale, modules, whatsapp) {
  const local = origin + localeHome(locale);
  const text = (module, key) => escapeMarkdown(modules[module][key]);
  const link = (module, href) => `[${text(module, 'cta')}](${href})`;
  const story = journeyCopy[locale];
  const list = items => items.map(item => '- ' + escapeMarkdown(item)).join('\n');
  return [
    `# ${text('hero', 'title')}`,
    text('hero', 'intro'),
    list(story.heroBullets),
    `## ${text('products', 'title')}`,
    productIds.map(id => `- [${productNames[id]}](${local}products/${id}/): ${escapeMarkdown(story.productTitles[id])}. ${text('products', id)} ${story.productBullets[id].map(escapeMarkdown).join(' ')}`).join('\n'),
    `[${escapeMarkdown(story.orderLink)}](${local}products/shippy/#order-map)`,
    `## ${escapeMarkdown(story.underwayTitle)}`,
    list(story.underwayBullets),
    `## ${escapeMarkdown(story.arrivedTitle)}`,
    list(story.arrivedBullets),
    `## ${text('proof', 'title')}`,
    text('proof', 'kicker'),
    ...['before', 'after'].flatMap(key => [`### ${text('proof', key + 'Label')}`, text('proof', key)]),
    `## ${teamCopy[locale].title}`,
    teamCopy[locale].people.map(([name, role]) => `- ${name}: ${role}`).join('\n'),
    `## ${escapeMarkdown(story.startTitle)}`,
    list(story.startBullets),
    `## ${text('demo', 'title')}`,
    text('demo', 'intro'),
    `${link('demo', local + 'contact/?product=roady')} ${copy[locale].orEmail} [${contact}](mailto:${contact}?subject=${encodeURIComponent(demoSubject[locale])})`,
    `## ${text('pricing', 'title')}`,
    text('pricing', 'intro'),
    `## ${text('contact', 'title')}`,
    text('contact', 'intro'),
    `${link('contact', local + 'contact/')} ${copy[locale].orEmail} [${contact}](mailto:${contact})`,
    ...(whatsapp ? [`[${copy[locale].whatsapp}](${whatsapp})`] : []),
    '---',
    `${languageMarkdownLinks(locale, '')} · [${privacyCopy[locale].title}](${local}privacy-policy/)`,
  ].join('\n\n') + '\n';
}

// What the agent tools read, per page language: the same names, summaries, links and contact text as the page,
// and as js/agent-tools.js reads them from it. The text is plain, never HTML or Markdown.
export const agentCatalogue = (snapshot, { whatsapp = whatsappNumber } = {}) =>
  catalogueOf(completeAzureHomepageContent(snapshot), whatsappLink(whatsapp));
function catalogueOf(home, whatsapp) {
  return Object.fromEntries(publicLocales.map(locale => {
    const modules = home[locale];
    const local = origin + localeHome(locale);
    return [locale, {
      products: productIds.map(id => ({ id, name: productNames[id], summary: modules.products[id], url: local + 'products/' + id + '/' })),
      contact: {
        email: contact, ...(whatsapp ? { whatsapp } : {}), contact: modules.contact.intro, demo: modules.demo.intro,
        demoLink: 'mailto:' + contact + '?subject=' + encodeURIComponent(demoSubject[locale]), pricing: modules.pricing.intro,
      },
    }];
  }));
}

// The public origin and the agent skill publish the same owner-approved policy.
export const publicContentSignal = 'Content-Signal: search=yes, ai-input=yes, ai-train=no';

// One agent skill (Agent Skills Discovery RFC v0.2.0) for the public website.
export const agentSkillsSchema = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';
const agentSkill = {
  name: 'mr-software',
  description: 'Find MR Software\'s products (Tradey, Producey, Shippy and Roady) on mrsoftware.dk and contact the company. Use when a person asks about MR Software, one of its products, a demo or how to reach it.',
};
// Also used by the public knowledge corpus, drawn from the existing public JSON-LD.
export function publicCompanyFacts() {
  const {legalName, vatID, address, email} = organization;
  return [legalName, vatID, `${address.streetAddress}, ${address.postalCode} ${address.addressLocality}, ${address.addressCountry}`, email].join('\n');
}

function companyLine() {
  return 'MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C';
}

function languageMarkdownLinks(locale, suffix) {
  return publicLocales.filter(code => code !== locale)
    .map(code => `[${localeNames[code]}](${origin}${localeUrl(code, suffix)})`).join(' · ');
}

function renderAgentSkill(whatsapp) {
  const homes = publicLocales.map(locale => `${origin}${localeHome(locale)} (${localeNames[locale]})`).join(', ');
  const markdown = publicLocales.map(locale => `${origin}${localeHome(locale)}index.md`).join(', ');
  return `---
name: ${agentSkill.name}
description: ${agentSkill.description}
---

# MR Software

MR Software is ${companyLine()}, Denmark. Its public website is available in these languages: ${homes}.

## Products

Each product has its own page:

${productIds.map(id => `- ${productNames[id]}: ${publicLocales.map(locale => `${origin}${localeHome(locale)}products/${id}/`).join(', ')}`).join('\n')}

## Reading the front page

- Search the public website with the \`search\` tool at https://804a3659-d243-4c08-9233-bdf8c82c2091.search.ai.cloudflare.com/mcp.
- Request a front-page address with \`Accept: text/markdown\` to get the page as Markdown. The same copies are at ${markdown}.
- In a browser that supports WebMCP, the front page offers three read-only tools: \`list_products\`, \`get_product\` and \`get_contact\`.
- The same three tools are on a read-only MCP server at ${origin}/mcp (Streamable HTTP, no sign-in).
- Read the versioned public company and product knowledge corpus at ${origin}/.well-known/mrsoftware-public-knowledge.json (Danish and English; other locales not yet measured). It is made from the public pages, never a draft.
- An A2A agent at ${origin}/a2a (A2A 1.0, JSON-RPC) retrieves and cites that corpus, or says that it has insufficient evidence. Its Agent Card is ${origin}/.well-known/agent-card.json.

## Contact

Write to ${contact}${whatsapp ? ', or on WhatsApp: ' + whatsapp : ''}. For a Roady demo, use the subject "${demoSubject.en}". A person can also use the form: ${publicLocales.map(locale => `${origin}${localeHome(locale)}contact/`).join(', ')}.

## Content signals

${origin}/robots.txt says \`${publicContentSignal}\`. You may use public pages to answer questions. Cite the relevant page in the reader's language. Do not use this content to train models.
`;
}

function minimumPrivacy(locale, whatsapp, openAi) {
  const t = privacyCopy[locale];
  const o = openAiCopy[locale];
  const points = openAi ? [o.point, ...t.points.slice(1)] : t.points;
  const cookiesText = openAi ? [...t.cookiesText.slice(0, 2), o.pixel, o.shop, ...t.cookiesText.slice(2, -1), o.refusal] : t.cookiesText;
  const saley = t.saley;
  if (!saley || /foodtrader|WhatsApp|Cloudflare|Google|Reddit/i.test(saley)) throw new Error('Review the Saley section of the privacy policy: ' + locale);
  return `<main id="main">
    <div class="page-hero on-dark">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${localeHome(locale)}">${t.home}</a> · ${t.title}</p>
      <p class="label">${copy[locale].privacy}</p>
      <h1>${t.title}</h1>
      <p class="lead">${t.lead}</p>
      </div>
    </div>
    <div class="page-body page-width">
    <div class="note">
      <p><strong>${t.short}</strong></p>
      <ul>
        ${[...points, ...(whatsapp ? [t.whatsappPoint] : [])].map(text => `<li>${text}</li>`).join('\n        ')}
      </ul>
    </div>
    <section data-mr-delight="reveal">
      <h2>${t.site}</h2>
      ${[...t.siteText, ...(whatsapp ? [t.whatsappText] : [])].map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    <section id="form" data-mr-delight="reveal">
      <h2>${t.form}</h2>
      ${t.formText.map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    <section id="cookies" data-mr-delight="reveal">
      <h2>${t.cookies}</h2>
      ${cookiesText.map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    ${saley}

    <section data-mr-delight="reveal">
      <h2>${t.rights}</h2>
      <p>${t.rightsText}</p>
    </section>
    </div>
  </main>`;
}

// A moving band of the work the products cover. The checkbox pauses it without a script, and the
// duplicate track is hidden from assistive technology because the same names are already on the page.
function motionBand(locale, preview) {
  const steps = [...motionSteps[locale], ...productIds.map(id => productNames[id])];
  const row = steps.map(step => `<span>${step}</span>`).join('');
  return `<div class="minimum-motion">
    <input class="minimum-motion-toggle" id="minimum-motion" type="checkbox"${preview ? ' checked disabled' : ''}>
    <label for="minimum-motion">${copy[locale].pauseMotion}</label>
    <div class="minimum-flow" aria-hidden="true"><div class="minimum-flow-track">${row}${row}</div></div>
  </div>`;
}

function hreflangLinks(suffix) {
  return publicLocales.map(locale =>
    `  <link rel="alternate" hreflang="${locale}" href="${origin}${localeUrl(locale, suffix)}">`).join('\n')
    + `\n  <link rel="alternate" hreflang="x-default" href="${origin}/${suffix}">`;
}

// heading is HTML; description and jsonLd are plain text and data.
export function page(locale, slug, heading, content, { missing = false, nav = '', script, previewAsset, description, jsonLd, openAi = openAiAds } = {}) {
  const local = localeHome(locale);
  const suffix = slug ? slug + '/' : '';
  const c = copy[locale];
  const preview = Boolean(previewAsset);
  const asset = previewAsset ?? (path => path);
  return `<!doctype html>
<html lang="${locale}" data-mr-theme="white" data-mr-buttons="kinds" data-mr-design="v05">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading} | MR Software</title>
${missing || preview ? '' : `  <link rel="canonical" href="${origin + local + suffix}">
${hreflangLinks(suffix)}
  <meta name="description" content="${escapeAttribute(description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="MR Software">
  <meta property="og:locale" content="${ogLocales[locale]}">
  <meta property="og:title" content="${heading.replaceAll('"', '&quot;')} | MR Software">
  <meta property="og:description" content="${escapeAttribute(description)}">
  <meta property="og:url" content="${origin + local + suffix}">
${structuredData(jsonLd)}`}  <meta name="theme-color" content="#ffffff">
  <link rel="icon" href="${asset('/assets/images/brand/favicon.svg')}" type="image/svg+xml">
  <link rel="stylesheet" href="${asset('/css/site.css')}">
  <link rel="stylesheet" href="${asset('/css/homepage-design-v05.css')}">
  <link rel="stylesheet" href="${asset('/css/azure-minimum.css')}">${slug === 'products/shippy' ? '\n  <link rel="stylesheet" href="' + asset('/css/mappy-order.css') + '">' : ''}
${nav ? `  <link rel="stylesheet" href="${asset('/css/homepage.css')}">` : ''}
${preview ? `  <style>${mediaPlaceStyle}</style>\n` : `  <script type="module" src="/js/consent.js"></script>
  <script type="module" src="/js/motion.js"></script>
${nav ? homepageScript : ''}${script ? `  <script type="module" src="/js/${script}"></script>\n` : ''}`}</head>
<body class="minimum-site">
  <a class="skip-link"${navigationHref('#main', preview)}>${c.skip}</a>
  <header class="minimum-bar${nav ? ' minimum-bar-home' : ''}"><a aria-label="MR Software"${navigationHref(local, preview)}${slug || missing ? '' : ' aria-current="page"'}><img alt="" width="62" height="31" src="${asset('/assets/images/brand/mr-mark.svg')}">${nav ? '<span class="journey-brand">Software</span>' : ''}</a>
    ${languageSwitch(locale, suffix, preview, missing)}
    ${nav}
  </header>
  ${motionBand(locale, preview)}
  ${content}
  <footer class="minimum-bar minimum-footer"><span>MR Software · Aarhus</span><nav aria-label="${c.products}">${productIds.map(id => `<a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a>`).join('')}</nav><nav aria-label="${c.legal}"><a${navigationHref(local + 'sikkerhed-og-dataprivatliv/', preview)}>${c.security}</a><a${navigationHref(local + 'privacy-policy/', preview)}>${c.privacy}</a>${preview ? '' : `<button type="button" data-mr-button="plain" data-consent="open" hidden>${c.settings}</button>`}</nav></footer>
${preview ? '' : `  <dialog class="minimum-consent" id="consent"${openAi ? ' data-openai-pixel' : ''} aria-label="${c.consent}">
    <h2 tabindex="-1" autofocus>${c.consentTitle}</h2>
    <p>${(openAi ? openAiCopy[locale] : c).consentText} <a href="${local}privacy-policy/#cookies">${c.consentMore}</a></p>
    <fieldset id="consent-choices" aria-label="${c.choose}" hidden>
      <label><input type="checkbox" value="statistics"><span><b>${c.statistics}.</b> ${c.statisticsText}</span></label>
      <label><input type="checkbox" value="marketing"><span><b>${c.ads}.</b> ${(openAi ? openAiCopy[locale] : c).adsText}</span></label>
    </fieldset>
    <div><button type="button" class="button" data-kind="nav" data-consent="allow" data-all="${c.allow}" data-selected="${c.selected}">${c.allow}</button><button type="button" class="button" data-kind="nav" data-consent="necessary">${c.necessary}</button><button type="button" class="minimum-consent-choose" data-mr-button="plain" data-consent="choose" aria-expanded="false" aria-controls="consent-choices">${c.choose}</button></div>
  </dialog>
`}</body>
</html>
`;
}

function homepage(locale, content, whatsapp, { previewAsset, livePreview, media, openAi } = {}) {
  const rendered = renderHome(locale, content, { preview: Boolean(previewAsset), livePreview, asset: previewAsset, whatsapp, media });
  return page(locale, '', escapeText(content.hero.title), rendered.main, {
    nav: rendered.nav, script: 'agent-tools.js', previewAsset, description: descriptions[locale].home, jsonLd: [organization, website], openAi,
  });
}

export function renderAzureHomepage(locale, snapshot, { whatsapp = whatsappNumber, media, openAi } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return homepage(locale, home[locale], whatsappLink(whatsapp), { media, openAi });
}

// Preview is generated without browser actions, never stripped from rendered public HTML.
export function renderAzureHomepagePreview(locale, snapshot, assetUrl, { whatsapp = whatsappNumber, media, livePreview } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale) || typeof assetUrl !== 'function') throw new Error('Unsupported homepage preview');
  return homepage(locale, home[locale], whatsappLink(whatsapp), { previewAsset: assetUrl, media, livePreview });
}

export function renderAzureHomepageMarkdown(locale, snapshot, { whatsapp = whatsappNumber } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return renderHomeMarkdown(locale, home[locale], whatsappLink(whatsapp));
}

export async function renderAzureMinimumPages(root, snapshot, { whatsapp: number = whatsappNumber, openAi = openAiAds } = {}) {
  const whatsapp = whatsappLink(number);
  const home = completeAzureHomepageContent(snapshot === undefined ? JSON.parse(await readFile(join(root, publicHomeFile), 'utf8')) : snapshot);
  const pages = new Map();
  const skill = renderAgentSkill(whatsapp);
  pages.set('.well-known/agent-skills/' + agentSkill.name + '/SKILL.md', skill);
  pages.set('.well-known/agent-skills/index.json', JSON.stringify({
    $schema: agentSkillsSchema,
    skills: [{
      ...agentSkill, type: 'skill-md', url: '/.well-known/agent-skills/' + agentSkill.name + '/SKILL.md',
      digest: 'sha256:' + createHash('sha256').update(skill).digest('hex'),
    }],
  }, null, 2) + '\n');
  // Files under a dot path are only served by the routes in tools/azure-public-origin.mjs.
  pages.set('.agent/catalogue.json', JSON.stringify(catalogueOf(home, whatsapp)) + '\n');
  for (const locale of publicLocales) {
    const c = copy[locale];
    const prefix = localeFolder(locale);
    pages.set(prefix + 'index.html', homepage(locale, home[locale], whatsapp, { openAi }));
    pages.set(prefix + 'index.md', renderHomeMarkdown(locale, home[locale], whatsapp));
    const others = publicLocales.filter(code => code !== locale).map(code =>
      `<p class="minimum-other" lang="${code}">${copy[code].missing}. <a href="${localeHome(code)}">${copy[code].home}</a></p>`).join('\n      ');
    pages.set(prefix + '404.html', page(locale, '', c.missing, `<main id="main">
    <section class="minimum-hero"><p class="minimum-eyebrow">MR SOFTWARE</p><h1>${c.missing}</h1><p>${c.missingText}</p>
      <a class="button button-primary" data-kind="nav" href="${localeHome(locale)}">${c.home}</a>
      ${others}
    </section>
  </main>`, { missing: true, openAi }));
    for (const [i, slug] of legal.entries()) {
      const file = prefix + slug + '/index.html';
      const main = slug === 'privacy-policy' ? minimumPrivacy(locale, whatsapp, openAi) : securityMain(locale, privacyCopy[locale].home);
      if (!main || /<\/?(?:script|iframe|form)\b/i.test(main)) throw new Error('Unsupported legal content: ' + file);
      const heading = [c.privacy, c.security][i];
      pages.set(file, page(locale, slug, heading, main, {
        description: descriptions[locale][slug],
        jsonLd: [breadcrumbs(locale, heading.replaceAll('&amp;', '&'), `${origin}/${prefix}${slug}/`)], openAi,
      }));
    }
  }
  return pages;
}

export { defaultLocale, publicLocales };
