import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  agentProductIds, breadcrumbs, contact, escapeMarkdown, escapeText, organizationId, origin, page, productNames, publicHomeFile,
  validateAzureHomepageContent,
} from './azure-minimum-pages.mjs';

// One page per product and language: what it is, who it is for, what it does, how to start and what it costs.
// Every statement was checked against the product's own code on 24 December 2026. State only what works for a
// customer today, and keep "notYet" true: move a line up when the product can do it, and never name a customer.
// The summary and the price come from the homepage content, so a text published in the CMS reaches these pages too.
const labels = {
  en: {
    what: 'What is', who: 'Who is it for?', features: 'What can it do?', notYet: 'What it does not do today', start: 'How do you get started?',
    price: 'What does it cost?', others: 'Other products', cta: 'Ask about', alt: 'Dansk', home: 'Home',
  },
  da: {
    what: 'Hvad er', who: 'Hvem er det til?', features: 'Hvad kan det?', notYet: 'Det kan det ikke i dag', start: 'Hvordan kommer I i gang?',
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
      notYet: [
        'Tradey does not send offers or orders. An order stays a draft.',
        'Fields from PDF files and pictures are typed by hand. Only text files are read automatically.',
        'There is no ready-made connection to accounting or ERP systems.',
      ],
      start: 'Write to us about how you collect offers today. We agree the first workflow with you, set up your workspace and give your people access. Tradey runs in the browser, and there is no self-service sign-up.',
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
      notYet: [
        'Tradey sender ikke tilbud eller ordrer. En ordre forbliver en kladde.',
        'Felter fra PDF-filer og billeder tastes ind i hånden. Kun tekstfiler bliver læst automatisk.',
        'Der er ingen færdig forbindelse til regnskabs- eller ERP-systemer.',
      ],
      start: 'Skriv til os om, hvordan I samler tilbud i dag. Vi aftaler den første arbejdsgang med jer, sætter jeres arbejdsområde op og giver jeres medarbejdere adgang. Tradey kører i browseren, og man kan ikke selv oprette sig.',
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
        ['History', 'See earlier receipts for each product and location. Recorded receipts cannot be edited or deleted.'],
        ['Roles', 'Administrators manage products and locations, and employees record receipts.'],
      ],
      notYet: [
        'Producey cannot move, correct or take goods out of stock yet.',
        'Customer orders, reservations, picking and dispatch are planned, not ready.',
        'There is no ready-made connection to ERP, accounting or barcode systems.',
      ],
      start: 'Write to us about what you make and how you record stock today. We check with you whether goods received is the right place to start, and give your people access. Producey runs in the browser on computer and phone, in English, and there is no self-service sign-up.',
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
        ['Historik', 'Se tidligere modtagelser for hver vare og lokation. Registrerede modtagelser kan ikke rettes eller slettes.'],
        ['Roller', 'Administratorer styrer varer og lokationer, og medarbejdere registrerer modtagelser.'],
      ],
      notYet: [
        'Producey kan endnu ikke flytte, rette eller trække varer fra lageret.',
        'Kundeordrer, reservationer, pluk og afsendelse er planlagt, men ikke klar.',
        'Der er ingen færdig forbindelse til ERP-, regnskabs- eller stregkodesystemer.',
      ],
      start: 'Skriv til os om, hvad I producerer, og hvordan I registrerer lager i dag. Vi afklarer sammen, om varemodtagelse er det rigtige sted at starte, og giver jeres medarbejdere adgang. Producey kører i browseren på computer og telefon, på engelsk, og man kan ikke selv oprette sig.',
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
      notYet: [
        'Shippy does not book transport with a carrier. Booking is simulated in the current version.',
        'Automatic container tracking is not switched on. The status is what is recorded on the order.',
        'Shippy does not make customs declarations or create invoices.',
      ],
      start: 'Write to us about how you share orders and documents with your customers or your forwarder today. We agree the first workflow, set up your workspace and give your people access. Shippy runs in the browser on computer and phone, in Danish and English, and there is no self-service sign-up.',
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
      notYet: [
        'Shippy booker ikke transport hos en transportør. Booking er simuleret i den nuværende version.',
        'Automatisk containersporing er ikke slået til. Status er det, der er registreret på ordren.',
        'Shippy laver ikke toldangivelser og opretter ikke fakturaer.',
      ],
      start: 'Skriv til os om, hvordan I deler ordrer og dokumenter med jeres kunder eller jeres speditør i dag. Vi aftaler den første arbejdsgang, sætter jeres arbejdsområde op og giver jeres medarbejdere adgang. Shippy kører i browseren på computer og telefon, på dansk og engelsk, og man kan ikke selv oprette sig.',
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
      notYet: [
        'The version we show today uses example data. No transport system is connected until we have agreed and set it up with you.',
        'Roady shows planned stops, not a live GPS position, a driving route or its own arrival estimate.',
        'Roady does not send anything to carriers or customs.',
      ],
      start: 'Ask us for a walkthrough with example data. Then we look at where your delivery data comes from and agree the first workflow. Roady runs in the browser on computer and phone, in English, Danish, German, Swedish and Norwegian, and there is no self-service sign-up.',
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
      notYet: [
        'Den version, vi viser i dag, bruger eksempeldata. Der er ikke forbundet et transportsystem, før vi har aftalt det og sat det op med jer.',
        'Roady viser planlagte stop, ikke en live GPS-position, en kørerute eller sit eget ankomstestimat.',
        'Roady sender ikke noget til transportører eller told.',
      ],
      start: 'Bed os om en gennemgang med eksempeldata. Derefter ser vi på, hvor jeres leveringsdata kommer fra, og aftaler den første arbejdsgang. Roady kører i browseren på computer og telefon, på engelsk, dansk, tysk, svensk og norsk, og man kan ikke selv oprette sig.',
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
const mailto = name => 'mailto:' + contact + '?subject=' + encodeURIComponent(name);

export function renderAzureProductPage(locale, id, snapshot) {
  const { t, text, modules, name } = read(locale, id, snapshot);
  const url = origin + address(locale, id);
  const section = (heading, body) => `<section>\n      <h2>${heading}</h2>\n      ${body}\n    </section>`;
  const paragraph = value => `<p>${escapeText(value)}</p>`;
  const button = `<a class="button button-primary" data-kind="nav" href="${mailto(name)}">${t.cta} ${name}</a>`;
  const main = `<main id="main">
    <div class="page-hero on-dark minimum-product">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${home(locale)}">${t.home}</a> · ${name}</p>
      <h1>${name}: ${escapeText(text.tagline)}</h1>
      <p class="lead">${escapeText(modules.products[id])}</p>
      <p>${button}</p>
      </div>
    </div>
    <div class="page-body page-width">
    ${section(`${t.what} ${name}?`, paragraph(text.what))}
    ${section(t.who, paragraph(text.who))}
    ${section(t.features, `<div class="grid">${text.features.map(([title, body]) =>
    `<div class="card"><h3>${escapeText(title)}</h3>${paragraph(body)}</div>`).join('\n      ')}</div>`)}
    ${section(t.notYet, `<ul>${text.notYet.map(item => `<li>${escapeText(item)}</li>`).join('')}</ul>`)}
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
  return [
    `# ${name}: ${escapeMarkdown(text.tagline)}`, escapeMarkdown(modules.products[id]),
    `## ${t.what} ${name}?`, escapeMarkdown(text.what),
    `## ${t.who}`, escapeMarkdown(text.who),
    `## ${t.features}`, list(text.features.map(([title, body]) => `${escapeMarkdown(title)}: ${escapeMarkdown(body)}`)),
    `## ${t.notYet}`, list(text.notYet.map(escapeMarkdown)),
    `## ${t.start}`, escapeMarkdown(text.start), `[${t.cta} ${name}](${mailto(name)})`,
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
