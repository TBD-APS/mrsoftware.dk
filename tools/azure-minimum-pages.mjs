import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';
import {
  cmsLegacyLocales, defaultLocale, localeFolder, localeHome, localeNames, localeUrl, ogLocales, publicLocales,
} from './azure-locales.mjs';
import {
  copy, demoSubject, descriptions, motionSteps, privacyCopy, teamCopy,
} from './azure-site-copy.mjs';
import { securityMain } from './azure-security-copy.mjs';
import bundledHome from './azure-homepage-content.json' with { type: 'json' };

export const contact = 'wp@mrsoftware.dk'; // The public MR Software address on every contact page.
// The company's Danish WhatsApp number, written as 45 and eight digits. While it is empty, WhatsApp is not offered:
// no button, no agent answer and no privacy text. When you set it, also move the date in every privacy lead in azure-site-copy.mjs.
export const whatsappNumber = '';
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

function navigationHref(href, preview) {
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


// Placeholders stand in for every picture and film until a real one is approved.
// The labels name the subject, so the layout can be reviewed before the media arrives.
const journeyCopy = {
  en: {
    image: 'Picture', video: 'Video', portrait: 'Portrait',
    heroBullets: ['Gather offers and documents in one place', 'See what is in stock', 'Follow the goods all the way'],
    heroMedia: 'The work in the warehouse',
    productTitles: { tradey: 'Offers and buying', producey: 'Stock in the factory', shippy: 'Freight with the customer', roady: 'Delivery to the store' },
    productBullets: {
      tradey: ['Gather supplier offers', 'See the margin before you buy'],
      producey: ['Record goods that arrive', 'See where the goods are'],
      shippy: ['Share the order with the forwarder', 'See what has been delivered'],
      roady: ['See planned stops', 'Count the goods when they arrive'],
    },
    productMedia: { tradey: 'Offers on the table', producey: 'Goods on the shelf', shippy: 'Order and documents', roady: 'Stop at the store' },
    underwayTitle: 'See the goods on the way',
    underwayBullets: ['The order leaves', 'The status follows', 'The receipt is recorded'],
    underwayMedia: 'The goods on the way',
    arrivedTitle: 'The goods have arrived',
    arrivedBullets: ['Count what arrived', 'Write down what is missing', 'Keep the photo with the job'],
    arrivedMedia: 'Handover at the door',
    proofMedia: 'The job on the screen',
    startTitle: 'How you get started',
    startBullets: ['Tell us what you want under control', 'We start with one product', 'Price on request'],
    startMedia: 'The first meeting',
    videoNote: 'Play and pause come with the film. Until then the still place stays.',
  },
  da: {
    image: 'Billede', video: 'Video', portrait: 'Portræt',
    heroBullets: ['Saml tilbud og bilag ét sted', 'Se hvad der er på lager', 'Følg varen hele vejen'],
    heroMedia: 'Arbejdet på lageret',
    productTitles: { tradey: 'Tilbud og indkøb', producey: 'Lager på fabrikken', shippy: 'Fragt med kunden', roady: 'Levering til butikken' },
    productBullets: {
      tradey: ['Saml leverandørtilbud', 'Se avancen før I køber'],
      producey: ['Registrér varer der kommer ind', 'Se hvor varen ligger'],
      shippy: ['Del ordren med speditøren', 'Se hvad der er leveret'],
      roady: ['Se planlagte stop', 'Tæl varerne når de kommer'],
    },
    productMedia: { tradey: 'Tilbud på bordet', producey: 'Varer på hylden', shippy: 'Ordre og dokumenter', roady: 'Stop ved butikken' },
    underwayTitle: 'Se varen undervejs',
    underwayBullets: ['Ordren går afsted', 'Status følger med', 'Modtagelsen bliver registreret'],
    underwayMedia: 'Varen undervejs',
    arrivedTitle: 'Varen er fremme',
    arrivedBullets: ['Tæl det der er kommet', 'Skriv hvis noget mangler', 'Gem billedet på sagen'],
    arrivedMedia: 'Modtagelse ved døren',
    proofMedia: 'Sagen på skærmen',
    startTitle: 'Sådan kommer I i gang',
    startBullets: ['Fortæl hvad I vil have styr på', 'Vi starter med ét produkt', 'Pris efter aftale'],
    startMedia: 'Første møde',
    videoNote: 'Afspil og pause kommer med filmen. Indtil da bliver den stille plads stående.',
  },
  sv: {
    image: 'Bild', video: 'Video', portrait: 'Porträtt',
    heroBullets: ['Samla offerter och underlag på ett ställe', 'Se vad som finns i lager', 'Följ varan hela vägen'],
    heroMedia: 'Arbetet på lagret',
    productTitles: { tradey: 'Offerter och inköp', producey: 'Lager i fabriken', shippy: 'Frakt med kunden', roady: 'Leverans till butiken' },
    productBullets: {
      tradey: ['Samla leverantörsofferter', 'Se marginalen innan ni köper'],
      producey: ['Registrera varor som kommer in', 'Se var varan ligger'],
      shippy: ['Dela ordern med speditören', 'Se vad som har levererats'],
      roady: ['Se planerade stopp', 'Räkna varorna när de kommer'],
    },
    productMedia: { tradey: 'Offerter på bordet', producey: 'Varor på hyllan', shippy: 'Order och dokument', roady: 'Stopp vid butiken' },
    underwayTitle: 'Se varan på väg',
    underwayBullets: ['Ordern går iväg', 'Status följer med', 'Mottagningen registreras'],
    underwayMedia: 'Varan på väg',
    arrivedTitle: 'Varan har kommit fram',
    arrivedBullets: ['Räkna det som kommit', 'Skriv om något saknas', 'Spara bilden på ärendet'],
    arrivedMedia: 'Överlämning vid dörren',
    proofMedia: 'Ärendet på skärmen',
    startTitle: 'Så kommer ni igång',
    startBullets: ['Berätta vad ni vill ha koll på', 'Vi börjar med en produkt', 'Pris efter överenskommelse'],
    startMedia: 'Första mötet',
    videoNote: 'Uppspelning och paus kommer med filmen. Tills dess står den stilla platsen kvar.',
  },
  nb: {
    image: 'Bilde', video: 'Video', portrait: 'Portrett',
    heroBullets: ['Samle tilbud og bilag på ett sted', 'Se hva som er på lager', 'Følg varen hele veien'],
    heroMedia: 'Arbeidet på lageret',
    productTitles: { tradey: 'Tilbud og innkjøp', producey: 'Lager på fabrikken', shippy: 'Frakt med kunden', roady: 'Levering til butikken' },
    productBullets: {
      tradey: ['Samle leverandørtilbud', 'Se marginen før dere kjøper'],
      producey: ['Registrer varer som kommer inn', 'Se hvor varen ligger'],
      shippy: ['Del ordren med speditøren', 'Se hva som er levert'],
      roady: ['Se planlagte stopp', 'Tell varene når de kommer'],
    },
    productMedia: { tradey: 'Tilbud på bordet', producey: 'Varer på hyllen', shippy: 'Ordre og dokumenter', roady: 'Stopp ved butikken' },
    underwayTitle: 'Se varen underveis',
    underwayBullets: ['Ordren går av gårde', 'Status følger med', 'Mottaket blir registrert'],
    underwayMedia: 'Varen underveis',
    arrivedTitle: 'Varen er fremme',
    arrivedBullets: ['Tell det som er kommet', 'Skriv hvis noe mangler', 'Lagre bildet på saken'],
    arrivedMedia: 'Mottak ved døren',
    proofMedia: 'Saken på skjermen',
    startTitle: 'Slik kommer dere i gang',
    startBullets: ['Fortell hva dere vil ha styr på', 'Vi starter med ett produkt', 'Pris etter avtale'],
    startMedia: 'Første møte',
    videoNote: 'Avspilling og pause kommer med filmen. Inntil da blir den stille plassen stående.',
  },
  de: {
    image: 'Bild', video: 'Video', portrait: 'Porträt',
    heroBullets: ['Angebote und Belege an einem Ort sammeln', 'Sehen, was auf Lager ist', 'Die Ware den ganzen Weg verfolgen'],
    heroMedia: 'Die Arbeit im Lager',
    productTitles: { tradey: 'Angebote und Einkauf', producey: 'Lager in der Fabrik', shippy: 'Fracht mit dem Kunden', roady: 'Lieferung an den Laden' },
    productBullets: {
      tradey: ['Lieferantenangebote sammeln', 'Die Marge vor dem Kauf sehen'],
      producey: ['Eingehende Waren erfassen', 'Sehen, wo die Ware liegt'],
      shippy: ['Die Bestellung mit dem Spediteur teilen', 'Sehen, was geliefert wurde'],
      roady: ['Geplante Stopps sehen', 'Die Ware zählen, wenn sie ankommt'],
    },
    productMedia: { tradey: 'Angebote auf dem Tisch', producey: 'Ware im Regal', shippy: 'Bestellung und Dokumente', roady: 'Stopp am Laden' },
    underwayTitle: 'Die Ware unterwegs sehen',
    underwayBullets: ['Die Bestellung geht raus', 'Der Status folgt', 'Der Empfang wird erfasst'],
    underwayMedia: 'Die Ware unterwegs',
    arrivedTitle: 'Die Ware ist angekommen',
    arrivedBullets: ['Zählen, was angekommen ist', 'Aufschreiben, was fehlt', 'Das Foto beim Vorgang behalten'],
    arrivedMedia: 'Übergabe an der Tür',
    proofMedia: 'Der Vorgang auf dem Bildschirm',
    startTitle: 'So starten Sie',
    startBullets: ['Sagen Sie uns, was Sie im Griff haben wollen', 'Wir beginnen mit einem Produkt', 'Preis auf Anfrage'],
    startMedia: 'Das erste Treffen',
    videoNote: 'Abspielen und Pause kommen mit dem Film. Bis dahin bleibt der stille Platz stehen.',
  },
  fi: {
    image: 'Kuva', video: 'Video', portrait: 'Muotokuva',
    heroBullets: ['Kokoa tarjoukset ja asiakirjat yhteen paikkaan', 'Näe, mitä on varastossa', 'Seuraa tavaraa koko matkan'],
    heroMedia: 'Työ varastossa',
    productTitles: { tradey: 'Tarjoukset ja ostot', producey: 'Varasto tehtaalla', shippy: 'Rahti asiakkaan kanssa', roady: 'Toimitus myymälään' },
    productBullets: {
      tradey: ['Kokoa toimittajien tarjoukset', 'Näe kate ennen ostoa'],
      producey: ['Kirjaa saapuvat tavarat', 'Näe, missä tavara on'],
      shippy: ['Jaa tilaus huolitsijan kanssa', 'Näe, mitä on toimitettu'],
      roady: ['Näe suunnitellut pysähdykset', 'Laske tavarat, kun ne saapuvat'],
    },
    productMedia: { tradey: 'Tarjoukset pöydällä', producey: 'Tavarat hyllyssä', shippy: 'Tilaus ja asiakirjat', roady: 'Pysähdys myymälässä' },
    underwayTitle: 'Näe tavara matkalla',
    underwayBullets: ['Tilaus lähtee', 'Tila seuraa mukana', 'Vastaanotto kirjataan'],
    underwayMedia: 'Tavara matkalla',
    arrivedTitle: 'Tavara on perillä',
    arrivedBullets: ['Laske saapunut', 'Kirjaa, jos jotain puuttuu', 'Säilytä kuva tehtävän yhteydessä'],
    arrivedMedia: 'Luovutus ovella',
    proofMedia: 'Tehtävä näytöllä',
    startTitle: 'Näin pääsette alkuun',
    startBullets: ['Kerro, mitä haluatte hallita', 'Aloitamme yhdellä tuotteella', 'Hinta pyynnöstä'],
    startMedia: 'Ensimmäinen tapaaminen',
    videoNote: 'Toisto ja tauko tulevat filmin mukana. Siihen asti hiljainen paikka jää paikalleen.',
  },
  nl: {
    image: 'Afbeelding', video: 'Video', portrait: 'Portret',
    heroBullets: ['Verzamel offertes en documenten op één plek', 'Zie wat er op voorraad is', 'Volg de goederen de hele weg'],
    heroMedia: 'Het werk in het magazijn',
    productTitles: { tradey: 'Offertes en inkoop', producey: 'Voorraad in de fabriek', shippy: 'Vracht met de klant', roady: 'Levering aan de winkel' },
    productBullets: {
      tradey: ['Verzamel leveranciersoffertes', 'Zie de marge voordat je koopt'],
      producey: ['Leg goederen vast die binnenkomen', 'Zie waar de goederen liggen'],
      shippy: ['Deel de order met de expediteur', 'Zie wat er is geleverd'],
      roady: ['Zie geplande stops', 'Tel de goederen wanneer ze aankomen'],
    },
    productMedia: { tradey: 'Offertes op tafel', producey: 'Goederen in het rek', shippy: 'Order en documenten', roady: 'Stop bij de winkel' },
    underwayTitle: 'Zie de goederen onderweg',
    underwayBullets: ['De order vertrekt', 'De status volgt', 'De ontvangst wordt vastgelegd'],
    underwayMedia: 'De goederen onderweg',
    arrivedTitle: 'De goederen zijn aangekomen',
    arrivedBullets: ['Tel wat er is aangekomen', 'Schrijf op wat ontbreekt', 'Bewaar de foto bij de klus'],
    arrivedMedia: 'Overdracht bij de deur',
    proofMedia: 'De klus op het scherm',
    startTitle: 'Zo begin je',
    startBullets: ['Vertel wat je onder controle wilt hebben', 'We beginnen met één product', 'Prijs op aanvraag'],
    startMedia: 'De eerste ontmoeting',
    videoNote: 'Afspelen en pauzeren komen met de film. Tot die tijd blijft de stille plek staan.',
  },
};

function placeholder(locale, label, kind, shape) {
  const copy = journeyCopy[locale];
  const word = kind === 'video' ? copy.video : kind === 'portrait' ? copy.portrait : copy.image;
  return `<figure class="minimum-placeholder minimum-placeholder-${shape}" data-placeholder="${kind}">
        <div class="minimum-placeholder-frame" role="img" aria-label="${escapeText(word + ': ' + label)}">
          <span>${word}</span>
          <span>${escapeText(label)}</span>
        </div>
      </figure>`;
}

const bullets = items => `<ul class="minimum-bullets">${items.map(item => `<li>${escapeText(item)}</li>`).join('')}</ul>`;

function renderHome(locale, modules, { preview = false, asset = path => path, whatsapp = '' } = {}) {
  const local = localeHome(locale);
  const field = (module, key) => escapeText(modules[module][key]);
  const editable = (tag, module, key, attrs = '') =>
    `<${tag}${attrs} data-home-field="${module}.${key}" data-cms-id="${homeFieldIds.get(module + '.' + key)}">${field(module, key)}</${tag}>`;
  const section = (module, styles, body, aliases = []) =>
    `<section id="${module}" class="${styles}" data-home-module="${module}" aria-labelledby="home-${module}-title">
      ${aliases.map(id => `<span id="${id}" class="minimum-anchor" aria-hidden="true"></span>`).join('')}
      ${editable('h2', module, 'title', ` id="home-${module}-title"`)}
      ${body}
    </section>`;
  const action = (module, href) => editable('a', module, 'cta', ` class="button button-primary" data-kind="nav"${navigationHref(href, preview)}`);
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
      <summary>${field('products', 'title')}</summary>
      <ul>${productIds.map(id => `<li><a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a></li>`).join('')}
        <li><a${navigationHref(local + '#products', preview)}>${copy[locale].allProducts}</a></li></ul>
    </details>
    <a${navigationHref(local + '#holdet', preview)}>${team.title}</a>
    <a${navigationHref(local + '#contact', preview)}>${field('contact', 'title')}</a>
  </nav>`;
  const story = journeyCopy[locale];
  const cards = productIds.map(id => `<li id="${id}" class="minimum-product-card minimum-product-card-${id}">
      ${placeholder(locale, story.productMedia[id], 'image', id)}
      <h3><a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a></h3>
      <strong class="minimum-card-title">${escapeText(story.productTitles[id])}</strong>
      ${editable('p', 'products', id)}
      ${bullets(story.productBullets[id])}</li>`).join('\n');
  const proof = ['before', 'after'].map(key =>
    `<div>${editable('h3', 'proof', key + 'Label')}${editable('p', 'proof', key)}</div>`).join('');
  const people = team.people.map(([name, role]) => `<li>${placeholder(locale, name, 'portrait', 'portrait')}<strong>${name}</strong><span>${role}</span></li>`).join('');
  return { nav, main: `<main id="main">
    <section id="hero" class="minimum-hero minimum-hero-stage" data-home-module="hero" aria-labelledby="home-hero-title">
      <div class="minimum-hero-copy">
        ${editable('h1', 'hero', 'title', ' id="home-hero-title"')}
        ${editable('p', 'hero', 'intro')}
        ${bullets(story.heroBullets)}
        <p class="minimum-hero-actions">
          <a class="button button-primary" data-kind="nav"${navigationHref(whatsapp ? '#contact' : local + 'contact/', preview)}>${field('contact', 'cta')}</a>
          <a class="button" data-kind="nav" data-variant="outline"${navigationHref('#products', preview)}>${field('products', 'title')}</a>
        </p>
      </div>
      ${placeholder(locale, story.heroMedia, 'image', 'hero')}
    </section>
    ${section('products', 'minimum-products', `<ul>${cards}</ul>`, ['solutions', 'produkter'])}
    <section id="undervejs" class="minimum-journey minimum-journey-wide" aria-labelledby="home-undervejs-title">
      ${placeholder(locale, story.underwayMedia, 'video', 'wide')}
      <div>
        <h2 id="home-undervejs-title">${escapeText(story.underwayTitle)}</h2>
        ${bullets(story.underwayBullets)}
        <p class="minimum-video-note">${escapeText(story.videoNote)}</p>
      </div>
    </section>
    <section id="fremme" class="minimum-journey minimum-journey-tall" aria-labelledby="home-fremme-title">
      <div>
        <h2 id="home-fremme-title">${escapeText(story.arrivedTitle)}</h2>
        ${bullets(story.arrivedBullets)}
      </div>
      ${placeholder(locale, story.arrivedMedia, 'image', 'tall')}
    </section>
    ${section('proof', 'minimum-contact', `${editable('p', 'proof', 'kicker', ' class="minimum-eyebrow"')}
      ${placeholder(locale, story.proofMedia, 'image', 'screen')}
      <div class="minimum-proof">${proof}</div>`, ['results'])}
    <section id="holdet" class="minimum-team" aria-labelledby="home-team-title">
      <h2 id="home-team-title">${team.title}</h2>
      <ul>${people}</ul>
    </section>
    <section id="start" class="minimum-journey minimum-journey-start" aria-labelledby="home-start-title">
      <div>
        <h2 id="home-start-title">${escapeText(story.startTitle)}</h2>
        ${bullets(story.startBullets)}
      </div>
      ${placeholder(locale, story.startMedia, 'image', 'wide')}
    </section>
    ${section('demo', 'minimum-contact', `${editable('p', 'demo', 'intro')}
      ${action('demo', local + 'contact/?product=roady')}
      ${email(demoSubject[locale])}`, ['mini-demo'])}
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
    `${story.image}: ${escapeMarkdown(story.heroMedia)}`,
    `## ${text('products', 'title')}`,
    productIds.map(id => `- [${productNames[id]}](${local}products/${id}/): ${escapeMarkdown(story.productTitles[id])}. ${text('products', id)} ${story.productBullets[id].map(escapeMarkdown).join(' ')}`).join('\n'),
    `## ${escapeMarkdown(story.underwayTitle)}`,
    list(story.underwayBullets),
    `${story.video}: ${escapeMarkdown(story.underwayMedia)}`,
    escapeMarkdown(story.videoNote),
    `## ${escapeMarkdown(story.arrivedTitle)}`,
    list(story.arrivedBullets),
    `${story.image}: ${escapeMarkdown(story.arrivedMedia)}`,
    `## ${text('proof', 'title')}`,
    text('proof', 'kicker'),
    `${story.image}: ${escapeMarkdown(story.proofMedia)}`,
    ...['before', 'after'].flatMap(key => [`### ${text('proof', key + 'Label')}`, text('proof', key)]),
    `## ${teamCopy[locale].title}`,
    teamCopy[locale].people.map(([name, role]) => `- ${name}: ${role}`).join('\n'),
    `## ${escapeMarkdown(story.startTitle)}`,
    list(story.startBullets),
    `${story.image}: ${escapeMarkdown(story.startMedia)}`,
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
- An A2A agent at ${origin}/a2a (A2A 1.0, JSON-RPC) answers a message with the products or the contact details. Its Agent Card is ${origin}/.well-known/agent-card.json.

## Contact

Write to ${contact}${whatsapp ? ', or on WhatsApp: ' + whatsapp : ''}. For a Roady demo, use the subject "${demoSubject.en}". A person can also use the form: ${publicLocales.map(locale => `${origin}${localeHome(locale)}contact/`).join(', ')}.

## Content signals

${origin}/robots.txt says \`${publicContentSignal}\`. You may use public pages to answer questions. Cite the relevant page in the reader's language. Do not use this content to train models.
`;
}

function minimumPrivacy(locale, whatsapp) {
  const t = privacyCopy[locale];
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
        ${[...t.points, ...(whatsapp ? [t.whatsappPoint] : [])].map(text => `<li>${text}</li>`).join('\n        ')}
      </ul>
    </div>
    <section>
      <h2>${t.site}</h2>
      ${[...t.siteText, ...(whatsapp ? [t.whatsappText] : [])].map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    <section id="form">
      <h2>${t.form}</h2>
      ${t.formText.map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    <section id="cookies">
      <h2>${t.cookies}</h2>
      ${t.cookiesText.map(text => `<p>${text}</p>`).join('\n      ')}
    </section>

    ${saley}

    <section>
      <h2>${t.rights}</h2>
      <p>${t.rightsText}</p>
    </section>
    </div>
  </main>`;
}

// A moving band of the work the products cover. The checkbox pauses it without a script, and the
// duplicate track is hidden from assistive technology because the same names are already on the page.
function motionBand(locale) {
  const steps = [...motionSteps[locale], ...productIds.map(id => productNames[id])];
  const row = steps.map(step => `<span>${step}</span>`).join('');
  return `<div class="minimum-motion">
    <input class="minimum-motion-toggle" id="minimum-motion" type="checkbox">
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
export function page(locale, slug, heading, content, { missing = false, nav = '', script, previewAsset, description, jsonLd } = {}) {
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
  <link rel="stylesheet" href="${asset('/css/azure-minimum.css')}">
${preview ? '' : `  <script type="module" src="/js/consent.js"></script>
${script ? `  <script type="module" src="/js/${script}"></script>\n` : ''}`}</head>
<body class="minimum-site">
  <a class="skip-link"${navigationHref('#main', preview)}>${c.skip}</a>
  <header class="minimum-bar${nav ? ' minimum-bar-home' : ''}"><a aria-label="MR Software"${navigationHref(local, preview)}${slug || missing ? '' : ' aria-current="page"'}><img alt="" width="62" height="31" src="${asset('/assets/images/brand/mr-mark.svg')}"></a>
    ${languageSwitch(locale, suffix, preview, missing)}
    ${nav}
  </header>
  ${motionBand(locale)}
  ${content}
  <footer class="minimum-bar minimum-footer"><span>MR Software · Aarhus</span><nav aria-label="${c.products}">${productIds.map(id => `<a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a>`).join('')}</nav><nav aria-label="${c.legal}"><a${navigationHref(local + 'sikkerhed-og-dataprivatliv/', preview)}>${c.security}</a><a${navigationHref(local + 'privacy-policy/', preview)}>${c.privacy}</a>${preview ? '' : `<button type="button" data-mr-button="plain" data-consent="open" hidden>${c.settings}</button>`}</nav></footer>
${preview ? '' : `  <section class="minimum-consent" id="consent" aria-label="${c.consent}" hidden>
    <p>${c.consentText} <a href="${local}privacy-policy/#cookies">${c.consentMore}</a></p>
    <div><button type="button" class="button" data-kind="nav" data-consent="allow">${c.allow}</button><button type="button" class="button" data-kind="nav" data-consent="necessary">${c.necessary}</button></div>
  </section>
`}</body>
</html>
`;
}

function homepage(locale, content, whatsapp, previewAsset) {
  const rendered = renderHome(locale, content, { preview: Boolean(previewAsset), asset: previewAsset, whatsapp });
  return page(locale, '', escapeText(content.hero.title), rendered.main, {
    nav: rendered.nav, script: 'agent-tools.js', previewAsset, description: descriptions[locale].home, jsonLd: [organization, website],
  });
}

export function renderAzureHomepage(locale, snapshot, { whatsapp = whatsappNumber } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return homepage(locale, home[locale], whatsappLink(whatsapp));
}

// Preview is generated without browser actions, never stripped from rendered public HTML.
export function renderAzureHomepagePreview(locale, snapshot, assetUrl, { whatsapp = whatsappNumber } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale) || typeof assetUrl !== 'function') throw new Error('Unsupported homepage preview');
  return homepage(locale, home[locale], whatsappLink(whatsapp), assetUrl);
}

export function renderAzureHomepageMarkdown(locale, snapshot, { whatsapp = whatsappNumber } = {}) {
  const home = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return renderHomeMarkdown(locale, home[locale], whatsappLink(whatsapp));
}

export async function renderAzureMinimumPages(root, snapshot, { whatsapp: number = whatsappNumber } = {}) {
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
    pages.set(prefix + 'index.html', homepage(locale, home[locale], whatsapp));
    pages.set(prefix + 'index.md', renderHomeMarkdown(locale, home[locale], whatsapp));
    const others = publicLocales.filter(code => code !== locale).map(code =>
      `<p class="minimum-other" lang="${code}">${copy[code].missing}. <a href="${localeHome(code)}">${copy[code].home}</a></p>`).join('\n      ');
    pages.set(prefix + '404.html', page(locale, '', c.missing, `<main id="main">
    <section class="minimum-hero"><p class="minimum-eyebrow">MR SOFTWARE</p><h1>${c.missing}</h1><p>${c.missingText}</p>
      <a class="button button-primary" data-kind="nav" href="${localeHome(locale)}">${c.home}</a>
      ${others}
    </section>
  </main>`, { missing: true }));
    for (const [i, slug] of legal.entries()) {
      const file = prefix + slug + '/index.html';
      const main = slug === 'privacy-policy' ? minimumPrivacy(locale, whatsapp) : securityMain(locale, privacyCopy[locale].home);
      if (!main || /<\/?(?:script|iframe|form)\b/i.test(main)) throw new Error('Unsupported legal content: ' + file);
      const heading = [c.privacy, c.security][i];
      pages.set(file, page(locale, slug, heading, main, {
        description: descriptions[locale][slug],
        jsonLd: [breadcrumbs(locale, heading.replaceAll('&amp;', '&'), `${origin}/${prefix}${slug}/`)],
      }));
    }
  }
  return pages;
}

export { defaultLocale, publicLocales };
