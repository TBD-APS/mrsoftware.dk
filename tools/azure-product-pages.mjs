import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  agentProductIds, breadcrumbs, escapeMarkdown, escapeText, organizationId, origin, page, productNames, publicHomeFile,
  validateAzureHomepageContent,
} from './azure-minimum-pages.mjs';

// One page per product and language: what it is, who it is for, what it does, how to start and what it costs.
// Every statement was checked against the product's own code on 24 December 2026. State only what works for a
// customer today, and never name a customer.
// The summary and the price come from the homepage content, so a text published in the CMS reaches these pages too.
const labels = {
  en: {
    what: 'What is', who: 'Who is it for?', features: 'What can it do?', start: 'How do you get started?',
    price: 'What does it cost?', others: 'Other products', cta: 'Ask about', alt: 'Dansk', home: 'Home',
  },
  da: {
    what: 'Hvad er', who: 'Hvem er det til?', features: 'Hvad kan det?', start: 'Hvordan kommer I i gang?',
    price: 'Hvad koster det?', others: 'Andre produkter', cta: 'Spørg om', alt: 'English', home: 'Forside',
  },
};
const products = {
  tradey: {
    en: {
      tagline: 'supplier offers, margins and order drafts',
      description: 'Tradey gathers supplier offers, source documents, margin calculations and order drafts for trading teams. A person makes every decision.',
      what: 'Tradey is a web workspace for teams that buy and sell goods. It keeps supplier offers, the documents behind them, products, suppliers and margin calculations together. Tradey prepares the work, and a person makes the decision.',
      who: 'Trading teams that collect offers from several suppliers and need to compare terms and margins before they buy. The idea came from food trading, where much of the work happens in messages and spreadsheets.',
      features: [
        ['Supplier offers', 'Create an offer draft, paste the supplier\'s original text and check each field against it. The history is kept.'],
        ['Documents', 'Upload text, PDF, JPEG or PNG files, correct the fields and approve them into an offer draft.'],
        ['Margins', 'Add costs to an offer and see the margin before you decide.'],
        ['Products and suppliers', 'Keep a catalogue of products and suppliers, with versions of each product profile.'],
        ['Order drafts', 'Put the buyer, supplier, product and terms together in a draft.'],
        ['Contacts and roles', 'Import contacts from a .vcf file, and manage branches, people and roles.'],
      ],
      start: 'Write to us about how you collect offers today. We agree the first workflow with you, set up your workspace and give your people access. Tradey runs in the browser.',
    },
    da: {
      tagline: 'leverandørtilbud, avancer og ordrekladder',
      description: 'Tradey samler leverandørtilbud, bilag, avanceberegninger og ordrekladder for handelsteams. Et menneske træffer alle beslutninger.',
      what: 'Tradey er et arbejdsområde på nettet til teams, der køber og sælger varer. Det samler leverandørtilbud, bilagene bag dem, varer, leverandører og avanceberegninger. Tradey forbereder arbejdet, og et menneske træffer beslutningen.',
      who: 'Handelsteams, der henter tilbud fra flere leverandører og skal sammenligne vilkår og avance, før de køber. Idéen kommer fra fødevarehandel, hvor meget af arbejdet foregår i beskeder og regneark.',
      features: [
        ['Leverandørtilbud', 'Opret en tilbudskladde, indsæt leverandørens originale tekst, og kontrollér hvert felt mod den. Historikken bliver gemt.'],
        ['Bilag', 'Upload tekst-, PDF-, JPEG- eller PNG-filer, ret felterne, og godkend dem til en tilbudskladde.'],
        ['Avancer', 'Læg omkostninger på et tilbud, og se avancen, før I beslutter jer.'],
        ['Varer og leverandører', 'Hold et katalog over varer og leverandører med versioner af hver vareprofil.'],
        ['Ordrekladder', 'Saml køber, leverandør, vare og vilkår i en kladde.'],
        ['Kontakter og roller', 'Importér kontakter fra en .vcf-fil, og styr afdelinger, personer og roller.'],
      ],
      start: 'Skriv til os om, hvordan I samler tilbud i dag. Vi aftaler den første arbejdsgang med jer, sætter jeres arbejdsområde op og giver jeres medarbejdere adgang. Tradey kører i browseren.',
    },
  },
  producey: {
    en: {
      tagline: 'goods received and stock by location',
      description: 'Producey records received goods and shows factory stock by product, location, batch and expiry date. See what it does today and how to start.',
      what: 'Producey is a web app for stock in a factory. You register products and storage locations, record the goods you receive and see what is in stock, where it is, and which batch and expiry date it has.',
      who: 'Factories that store finished goods and want one shared record of what came in and where it is.',
      features: [
        ['Stock overview', 'Find a product by its number or name, and see the total and the stock at each location.'],
        ['Goods received', 'Record a receipt with quantity, location and an optional note.'],
        ['Batch and expiry', 'Choose per product whether batch and expiry date must be filled in on receipt.'],
        ['Products and locations', 'Create products in one of seven units, and set up your own storage locations.'],
        ['History', 'See earlier receipts for each product and location.'],
        ['Roles', 'Administrators manage products and locations, and employees record receipts.'],
      ],
      start: 'Write to us about what you make and how you record stock today. We check with you whether goods received is the right place to start, and give your people access. Producey runs in the browser on computer and phone, in English.',
    },
    da: {
      tagline: 'varemodtagelse og lager pr. lokation',
      description: 'Producey registrerer varemodtagelse og viser fabrikkens lager pr. vare, lokation, batch og udløbsdato. Se, hvad det kan i dag, og kom i gang.',
      what: 'Producey er en webapp til lageret på en fabrik. I opretter varer og lagerlokationer, registrerer de varer, I modtager, og ser, hvad der er på lager, hvor det ligger, og hvilken batch og udløbsdato det har.',
      who: 'Fabrikker, der har færdigvarer på lager og vil have ét fælles overblik over, hvad der er kommet ind, og hvor det ligger.',
      features: [
        ['Lageroverblik', 'Find en vare på nummer eller navn, og se den samlede beholdning og beholdningen på hver lokation.'],
        ['Varemodtagelse', 'Registrér en modtagelse med antal, lokation og en note, hvis der er brug for det.'],
        ['Batch og udløb', 'Vælg for hver vare, om batch og udløbsdato skal udfyldes ved modtagelse.'],
        ['Varer og lokationer', 'Opret varer i en af syv enheder, og sæt jeres egne lagerlokationer op.'],
        ['Historik', 'Se tidligere modtagelser for hver vare og lokation.'],
        ['Roller', 'Administratorer styrer varer og lokationer, og medarbejdere registrerer modtagelser.'],
      ],
      start: 'Skriv til os om, hvad I producerer, og hvordan I registrerer lager i dag. Vi afklarer sammen, om varemodtagelse er det rigtige sted at starte, og giver jeres medarbejdere adgang. Producey kører i browseren på computer og telefon, på engelsk.',
    },
  },
  shippy: {
    en: {
      tagline: 'purchase orders shared by customer and forwarder',
      description: 'Shippy is a portal where freight customers and their forwarder share purchase orders, documents, messages and delivery status in one place.',
      what: 'Shippy is a customer portal for freight. The customer and the forwarder work on the same purchase order, with its lines, documents, messages and status, from order to delivery.',
      who: 'Freight forwarders and the customers they move goods for. It suits teams that now follow up on purchase orders in email and spreadsheets.',
      features: [
        ['Purchase orders', 'Create, approve and follow purchase orders, and find them again with search.'],
        ['Import of lines', 'Bring order lines in from a CSV or Excel file.'],
        ['Documents and messages', 'Keep files, links and messages on the order they belong to.'],
        ['Partial deliveries', 'Record what has arrived, and follow up on what is missing.'],
        ['Damage claims', 'Report damage with evidence, and record the decision.'],
        ['Overview', 'See orders across customers, with analytics based on the order data.'],
      ],
      start: 'Write to us about how you share orders and documents with your customers or your forwarder today. We agree the first workflow, set up your workspace and give your people access. Shippy runs in the browser on computer and phone, in Danish and English.',
    },
    da: {
      tagline: 'indkøbsordrer delt mellem kunde og speditør',
      description: 'Shippy er en portal, hvor fragtkunder og deres speditør deler indkøbsordrer, dokumenter, beskeder og leveringsstatus på ét sted.',
      what: 'Shippy er en kundeportal til fragt. Kunden og speditøren arbejder på den samme indkøbsordre med linjer, dokumenter, beskeder og status, fra ordre til levering.',
      who: 'Speditører og de kunder, de flytter varer for. Det passer til teams, der i dag følger op på indkøbsordrer i e-mails og regneark.',
      features: [
        ['Indkøbsordrer', 'Opret, godkend og følg indkøbsordrer, og find dem igen med søgning.'],
        ['Import af linjer', 'Hent ordrelinjer ind fra en CSV- eller Excel-fil.'],
        ['Dokumenter og beskeder', 'Saml filer, links og beskeder på den ordre, de hører til.'],
        ['Delleveringer', 'Registrér, hvad der er kommet, og følg op på det, der mangler.'],
        ['Skadesager', 'Anmeld en skade med dokumentation, og registrér afgørelsen.'],
        ['Overblik', 'Se ordrer på tværs af kunder med analyser, der bygger på ordredata.'],
      ],
      start: 'Skriv til os om, hvordan I deler ordrer og dokumenter med jeres kunder eller jeres speditør i dag. Vi aftaler den første arbejdsgang, sætter jeres arbejdsområde op og giver jeres medarbejdere adgang. Shippy kører i browseren på computer og telefon, på dansk og engelsk.',
    },
  },
  roady: {
    en: {
      tagline: 'store deliveries, goods received and exceptions',
      description: 'Roady gives stores and head office one view of deliveries: order status, planned stops, goods received, differences and exceptions.',
      what: 'Roady is a web workspace for deliveries to stores. Stores and head office see the same orders, shipment status and documents, count what arrived and settle differences together.',
      who: 'Companies with several stores, where store staff receive goods and coordinators at head office follow up. Dispatchers can use the list of exceptions.',
      features: [
        ['Orders and shipments', 'Search and filter orders, and see each shipment\'s status and history.'],
        ['Delivery window', 'Compare the expected or recorded arrival with the agreed window.'],
        ['Goods received', 'Count the goods, record differences and add a photo.'],
        ['Head office', 'See stores and planned stops on a map, answer questions from stores and decide on differences.'],
        ['Customs documents', 'Upload and download PDF, PNG and JPEG files on the shipment.'],
        ['Exceptions', 'Assign, acknowledge, resolve and reopen deliveries that need attention.'],
      ],
      start: 'Ask us for a walkthrough. Then we look at where your delivery data comes from and agree the first workflow. Roady runs in the browser on computer and phone, in English, Danish, German, Swedish and Norwegian.',
    },
    da: {
      tagline: 'butiksleveringer, varemodtagelse og afvigelser',
      description: 'Roady giver butikker og hovedkontor ét overblik over leveringer: ordrestatus, planlagte stop, varemodtagelse, differencer og afvigelser.',
      what: 'Roady er et arbejdsområde på nettet til leveringer til butikker. Butikker og hovedkontor ser de samme ordrer, forsendelsesstatus og dokumenter, tæller det, der er kommet, og afklarer differencer sammen.',
      who: 'Virksomheder med flere butikker, hvor butikspersonalet modtager varer, og koordinatorer på hovedkontoret følger op. Disponenter kan bruge listen over afvigelser.',
      features: [
        ['Ordrer og forsendelser', 'Søg og filtrér i ordrer, og se status og historik for hver forsendelse.'],
        ['Leveringsvindue', 'Sammenlign forventet eller registreret ankomst med det aftalte tidsrum.'],
        ['Varemodtagelse', 'Tæl varerne, registrér differencer, og tilføj et foto.'],
        ['Hovedkontor', 'Se butikker og planlagte stop på et kort, svar på spørgsmål fra butikker, og tag stilling til differencer.'],
        ['Tolddokumenter', 'Upload og hent PDF-, PNG- og JPEG-filer på forsendelsen.'],
        ['Afvigelser', 'Tildel, kvittér for, løs og genåbn leveringer, der kræver opmærksomhed.'],
      ],
      start: 'Bed os om en gennemgang. Derefter ser vi på, hvor jeres leveringsdata kommer fra, og aftaler den første arbejdsgang. Roady kører i browseren på computer og telefon, på engelsk, dansk, tysk, svensk og norsk.',
    },
  },
};

const home = locale => locale === 'da' ? '/da/' : '/';
const address = (locale, id) => `${home(locale)}products/${id}/`;
function read(locale, id, snapshot) {
  const locales = validateAzureHomepageContent(snapshot);
  if (!Object.hasOwn(locales, locale) || !Object.hasOwn(products, id)) throw new Error('Unsupported product page');
  return { t: labels[locale], text: products[id][locale], modules: locales[locale], name: productNames[id] };
}
const enquiry = (locale, id) => home(locale) + 'contact/?product=' + id;

// Each product page has its own hero shape and its own stops, so the four pages do not look alike.
const productJourney = {
  tradey: {
    hero: 'hero', heroKind: 'image',
    stops: [
      { shape: 'tall', kind: 'image', en: 'The offer', da: 'Tilbuddet' },
      { shape: 'square', kind: 'image', en: 'The document', da: 'Bilaget' },
      { shape: 'wide', kind: 'video', en: 'The order draft', da: 'Ordrekladden' },
    ],
    en: { media: 'Offers and papers on the table', bullets: ['Gather supplier offers', 'See the margin before you buy', 'Make an order draft'] },
    da: { media: 'Tilbud og papirer på bordet', bullets: ['Saml leverandørtilbud', 'Se avancen før I køber', 'Lav en ordrekladde'] },
  },
  producey: {
    hero: 'wide', heroKind: 'image',
    stops: [
      { shape: 'tall', kind: 'image', en: 'The shelf', da: 'Hylden' },
      { shape: 'wide', kind: 'video', en: 'Goods received', da: 'Modtagelsen' },
    ],
    en: { media: 'The factory stockroom', bullets: ['Record goods that arrive', 'See where the goods are', 'Keep batch and expiry'] },
    da: { media: 'Lageret på fabrikken', bullets: ['Registrér varer der kommer ind', 'Se hvor varen ligger', 'Hold styr på batch og udløb'] },
  },
  shippy: {
    hero: 'photo', heroKind: 'image',
    stops: [
      { shape: 'square', kind: 'image', en: 'The order', da: 'Ordren' },
      { shape: 'wide', kind: 'video', en: 'The delivery', da: 'Leveringen' },
    ],
    en: { media: 'Customer and forwarder on the same order', bullets: ['Share the order with the forwarder', 'Keep documents on the order', 'See what has been delivered'] },
    da: { media: 'Kunde og speditør om samme ordre', bullets: ['Del ordren med speditøren', 'Saml dokumenter på ordren', 'Se hvad der er leveret'] },
  },
  roady: {
    hero: 'hero', heroKind: 'video',
    stops: [
      { shape: 'wide', kind: 'image', en: 'The stops', da: 'Stoppene' },
      { shape: 'tall', kind: 'image', en: 'Goods received', da: 'Varemodtagelsen' },
    ],
    en: { media: 'Delivery at the store', bullets: ['See planned stops', 'Count the goods when they arrive', 'Follow up on what is missing'] },
    da: { media: 'Levering ved butikken', bullets: ['Se planlagte stop', 'Tæl varerne når de kommer', 'Følg op på det der mangler'] },
  },
};

const mediaWord = (locale, kind) => kind === 'video' ? 'Video' : locale === 'da' ? 'Billede' : 'Picture';
function productPlaceholder(locale, label, kind, shape) {
  const word = mediaWord(locale, kind);
  return `<figure class="minimum-placeholder minimum-placeholder-${shape}" data-placeholder="${kind}">
        <div class="minimum-placeholder-frame" role="img" aria-label="${escapeText(word + ': ' + label)}">
          <span>${word}</span>
          <span>${escapeText(label)}</span>
        </div>
      </figure>`;
}
const productBullets = items => `<ul class="minimum-bullets">${items.map(item => `<li>${escapeText(item)}</li>`).join('')}</ul>`;

export function renderAzureProductPage(locale, id, snapshot) {
  const { t, text, modules, name } = read(locale, id, snapshot);
  const url = origin + address(locale, id);
  const journey = productJourney[id];
  const story = journey[locale];
  const section = (heading, body) => `<section>\n      <h2>${heading}</h2>\n      ${body}\n    </section>`;
  const paragraph = value => `<p>${escapeText(value)}</p>`;
  const button = `<a class="button button-primary" data-kind="nav" href="${enquiry(locale, id)}">${t.cta} ${name}</a>`;
  const stops = journey.stops.map(stop => `<section class="minimum-journey minimum-journey-${stop.shape}">
      ${productPlaceholder(locale, stop[locale], stop.kind, stop.shape)}
      <h2>${escapeText(stop[locale])}</h2>
    </section>`).join('\n    ');
  // js/consent.js reads the product name for consented product-view events.
  const main = `<main id="main" class="minimum-product minimum-product-${id}" data-product="${name}">
    <section class="minimum-hero">
      <div class="minimum-hero-copy">
      <p class="breadcrumbs"><a href="${home(locale)}">${t.home}</a> · ${name}</p>
      <h1>${name}: ${escapeText(text.tagline)}</h1>
      <p class="lead">${escapeText(modules.products[id])}</p>
      ${productBullets(story.bullets)}
      <p>${button}</p>
      </div>
      ${productPlaceholder(locale, story.media, journey.heroKind, journey.hero)}
    </section>
    <div class="page-body">
    ${stops}
    ${section(`${t.what} ${name}?`, paragraph(text.what))}
    ${section(t.who, paragraph(text.who))}
    ${section(t.features, `<div class="grid">${text.features.map(([title, body]) =>
    `<div class="card"><h3>${escapeText(title)}</h3>${paragraph(body)}</div>`).join('\n      ')}</div>`)}
    ${section(t.start, paragraph(text.start) + `\n      <p>${button}</p>`)}
    ${section(t.price, paragraph(modules.pricing.intro))}
    ${section(t.others, `<ul>${agentProductIds.filter(other => other !== id).map(other =>
    `<li><a href="${address(locale, other)}">${productNames[other]}</a>: ${escapeText(modules.products[other])}</li>`).join('')}</ul>`)}
    </div>
  </main>`;
  return page(locale, 'products/' + id, `${name}: ${escapeText(text.tagline)}`, main, {
    description: text.description,
    jsonLd: [{
      '@type': 'SoftwareApplication', '@id': url + '#software', name, url, description: text.description, inLanguage: locale,
      applicationCategory: 'BusinessApplication', operatingSystem: 'Web browser', featureList: text.features.map(([title]) => title),
      publisher: { '@type': 'Organization', '@id': organizationId, name: 'MR Software', url: origin + '/' },
    }, breadcrumbs(locale, name, url)],
  });
}

// The same page as Markdown, like the front page's copy.
export function renderAzureProductMarkdown(locale, id, snapshot) {
  const { t, text, modules, name } = read(locale, id, snapshot);
  const other = locale === 'da' ? 'en' : 'da';
  const list = items => items.map(item => '- ' + item).join('\n');
  const journey = productJourney[id];
  const story = journey[locale];
  return [
    `# ${name}: ${escapeMarkdown(text.tagline)}`, escapeMarkdown(modules.products[id]),
    story.bullets.map(item => '- ' + escapeMarkdown(item)).join('\n'),
    `${mediaWord(locale, journey.heroKind)}: ${escapeMarkdown(story.media)}`,
    ...journey.stops.flatMap(stop => [`## ${escapeMarkdown(stop[locale])}`, `${mediaWord(locale, stop.kind)}: ${escapeMarkdown(stop[locale])}`]),
    `## ${t.what} ${name}?`, escapeMarkdown(text.what),
    `## ${t.who}`, escapeMarkdown(text.who),
    `## ${t.features}`, list(text.features.map(([title, body]) => `${escapeMarkdown(title)}: ${escapeMarkdown(body)}`)),
    `## ${t.start}`, escapeMarkdown(text.start), `[${t.cta} ${name}](${origin}${enquiry(locale, id)})`,
    `## ${t.price}`, escapeMarkdown(modules.pricing.intro),
    `## ${t.others}`, list(agentProductIds.filter(item => item !== id).map(item =>
      `[${productNames[item]}](${origin}${address(locale, item)}): ${escapeMarkdown(modules.products[item])}`)),
    '---', `[${t.home}](${origin}${home(locale)}) · [${t.alt}](${origin}${address(other, id)})`,
  ].join('\n\n') + '\n';
}

export async function renderAzureProductPages(root, snapshot) {
  const content = snapshot === undefined ? JSON.parse(await readFile(join(root, publicHomeFile), 'utf8')) : snapshot;
  return new Map(Object.keys(labels).flatMap(locale => agentProductIds.flatMap(id => {
    const folder = address(locale, id).slice(1);
    return [[folder + 'index.html', renderAzureProductPage(locale, id, content)], [folder + 'index.md', renderAzureProductMarkdown(locale, id, content)]];
  })));
}
