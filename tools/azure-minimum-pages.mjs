import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homepageFields } from '../cms/azure-homepage-fields.mjs';

export const contact = 'wp@mrsoftware.dk'; // The public MR Software address in both current contact pages.
// The company's Danish WhatsApp number, written as 45 and eight digits. While it is empty, WhatsApp is not offered:
// no button, no agent answer and no privacy text. When you set it, also move the date in both privacy leads below.
export const whatsappNumber = '';
export const origin = 'https://mrsoftware.dk';
export const publicHomeFile = 'tools/azure-homepage-content.json';
const legal = ['privacy-policy', 'sikkerhed-og-dataprivatliv'];
const copy = {
  en: {
    alt: 'Dansk', privacy: 'Privacy', security: 'Security &amp; data privacy', skip: 'Skip to content',
    missing: 'Page not found', missingText: 'The link is old, or the address is mistyped.', home: 'Go to the front page',
    consent: 'Cookies', consentText: 'May we use ad tags from Meta, LinkedIn and Google? They set cookies and tell those companies which pages you visit, and Meta also when you contact us, so we can measure our ads and show them to you there.',
    consentMore: 'Read more', allow: 'Allow', necessary: 'Only necessary', settings: 'Cookie settings',
    pauseMotion: 'Pause motion', orEmail: 'or write to', whatsapp: 'Write on WhatsApp',
  },
  da: {
    alt: 'English', privacy: 'Privatliv', security: 'Sikkerhed og dataprivatliv', skip: 'Hop til indhold',
    missing: 'Siden findes ikke', missingText: 'Linket er gammelt, eller adressen er skrevet forkert.', home: 'Gå til forsiden',
    consent: 'Cookies', consentText: 'Må vi bruge annoncetags fra Meta, LinkedIn og Google? De sætter cookies og fortæller de tre virksomheder, hvilke sider du besøger, og Meta også, når du kontakter os, så vi kan måle vores annoncer og vise dem til dig dér.',
    consentMore: 'Læs mere', allow: 'Tillad', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger',
    pauseMotion: 'Sæt bevægelse på pause', orEmail: 'eller skriv til', whatsapp: 'Skriv på WhatsApp',
  },
};

// A wrong number stops the build instead of sending a visitor to a stranger.
function whatsappLink(number) {
  if (!number) return '';
  if (!/^45\d{8}$/.test(number)) throw new Error('Write the WhatsApp number as 45 and eight digits');
  return 'https://wa.me/' + number;
}

const company = 'MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C';
// One description per page and language, for search results and link previews. Keep each under about 160 characters.
const descriptions = {
  en: {
    home: 'Software for purchasing, stock, logistics and delivery. Start with one product from MR Software in Aarhus. You do not need the whole package.',
    'privacy-policy': 'How MR Software handles personal data on mrsoftware.dk and in campaign emails: consent to ad tags, enquiries by email or form, and your rights.',
    'sikkerhed-og-dataprivatliv': 'How MR Software protects your data: access is closed by default, a person approves important actions, and each customer\'s data is kept apart.',
  },
  da: {
    home: 'Software til indkøb, lager, logistik og levering. Start med ét produkt fra MR Software i Aarhus. I behøver ikke købe hele pakken.',
    'privacy-policy': 'Sådan behandler MR Software persondata på mrsoftware.dk og i kampagnemails: samtykke til annoncetags, henvendelser og dine rettigheder.',
    'sikkerhed-og-dataprivatliv': 'Sådan beskytter MR Software dine data: adgang er lukket som standard, en person godkender vigtige handlinger, og hver kundes data holdes adskilt.',
  },
};
const mail = `<a href="mailto:${contact}">${contact}</a>`;
// The privacy source describes the former website: tags, forms, Cloudflare hosting and the closed foodtrader desk.
// This site has none of them, so only the Saley section comes from the source. Every page loads js/consent.js, which
// loads the ad tags (the Meta Pixel, and Google Tag Manager with LinkedIn and Google Ads) only after Allow, the front page also loads js/agent-tools.js, and the contact page js/contact.js, which sends the form to Saley. Review this text when any
// page loads another script or the consent script loads anything else.
const privacyCopy = {
  en: {
    lead: 'This policy covers the public pages on mrsoftware.dk and campaign emails sent by MR software I/S through Saley. The public-site section applies from 26 December 2026.',
    short: 'In short', points: [
      'We use ad tags from Meta, LinkedIn and Google to measure and show our ads, but only if you allow it. Until you do, the public pages set no cookies and send nothing to Meta, LinkedIn or Google.',
      'We do not sell your information. The front page also loads one small script for AI assistants, and it sends nothing.',
      'If you email us or send the form, we use what you write to answer you.',
      'We send Saley campaign emails with your consent. You can unsubscribe using the link in each campaign email.',
      `You can ask to see, correct or delete what we hold. Write to ${contact}.`,
    ],
    site: 'The public website', siteText: [
      `${company}, Denmark, VAT DK46743091, is the controller for the public pages. Write to ${mail}.`,
      'Every page loads one small script that asks whether you allow our ad tags and remembers your answer in your browser. The answer is not sent to us or to anyone else. The front page also loads one small script. It lets an AI assistant in your own browser, if you use one, read the products and contact details that the page shows. It stores nothing and sends nothing to us or to anyone else. The contact page also loads one small script, which sends the form. No page loads any other script unless you allow the ad tags. AI agents can also read the same products and contact details from two machine addresses on the site, /mcp and /a2a. They answer from the page text and keep nothing that an agent sends. If you allowed cookies on an earlier version of the site, they can still be in your browser, and you can delete them there. Microsoft Azure hosts the site in Sweden and may keep a technical connection log, such as the address requested and the time. We do not use that log to recognise a returning visitor, and we do not sell it.',
      'If you email us or send the form, we use the name, email address, company, product and message to answer you. The legal basis is Article 6(1)(b) of the General Data Protection Regulation when the message is part of answering your enquiry, and Article 6(1)(f) when we keep it long enough to follow up. We keep it while the enquiry is open and delete it when we no longer need it for that purpose. You can ask for deletion at the address above.',
    ],
    form: 'The contact form', formText: [
      'When you press Send, your browser sends what you wrote straight to Saley, our own sales system at saley.mrsoftware.dk. We save it there as an enquiry, so that we can answer you and follow up. Microsoft Azure hosts Saley in Sweden. When you start on the form, the page tells Saley to get ready. That request carries nothing you wrote. The page keeps nothing in your browser.',
      'To stop one network from sending a flood of messages, Saley counts the messages from the network you use. It keeps only a code made from the first part of your IP address, and replaces the count when a message arrives in a later hour.',
    ],
    // Shown only while whatsappNumber is set.
    whatsappPoint: 'If you write to us on WhatsApp, we use your number, profile name and messages to answer you.',
    whatsappText: 'If you write to us on WhatsApp, we receive your phone number, your WhatsApp profile name and your messages in the WhatsApp Business app, and we use them to answer you. The legal basis is the same as for email. We keep the conversation while the enquiry is open and delete it from our app when we no longer need it for that purpose. WhatsApp Ireland Limited, which is part of Meta, provides the service. It handles your information under its own privacy policy and may transfer it to countries outside the EU, including the United States. The WhatsApp button on our front page is only a link, and WhatsApp receives nothing from our page until you click it. You can always email us instead.',
    cookies: 'Cookies and ad tags', cookiesText: [
      'If you choose Allow, every page loads the Meta Pixel from Meta Platforms Ireland Ltd. It tells Meta which page you visit, which product the page is about, when you click to email us, and when you send the contact form and which product you chose in it, along with technical details about your browser and device. It does not send your email or anything else you write to us. It sets the cookie _fbp and, if you came from one of our ads, _fbc. Both are kept for up to 90 days. It also keeps a note in your browser\'s storage of the site you came from and when, under the names lastExternalReferrer and lastExternalReferrerTime. We use the pixel to measure our ads on Facebook and Instagram and to show them to people who have visited our pages. Meta can link the visit to what it already knows about you, for example if you are logged in to Facebook or Instagram, under its own privacy policy.',
      'MR software I/S and Meta are joint controllers for collecting the visit, the click and the fact that you sent the form, and passing them to Meta. Meta alone is responsible for what it does with the data afterwards. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation. Meta may transfer the data to the United States under the EU-U.S. Data Privacy Framework.',
      'If you choose Allow, every page also loads Google Tag Manager from Google Ireland Limited, which starts the two tags below. Google receives your IP address and technical details about your browser when it is loaded.',
      'The first is the LinkedIn Insight Tag from LinkedIn Ireland Unlimited Company. It tells LinkedIn which page you visit and which page you came from, along with your IP address, the time and technical details about your browser and device. It can also keep an identifier, li_adsId, in your browser\'s storage or in a cookie kept for up to 180 days. If you came from one of our LinkedIn ads, it can also set the cookies li_fat_id, kept for up to 30 days, and li_giant, kept for up to 7 days. LinkedIn also sets its own cookies on linkedin.com. We have switched off the part of the tag that reports clicks and time on the page.',
      'We use the tag to measure our ads on LinkedIn and to show them to people who have visited our pages. LinkedIn can link the visit to your LinkedIn profile. We only see figures for groups, not who you are. LinkedIn is responsible for its own use of the data under its own privacy policy, and it may transfer the data to countries outside the EU, including the United States, under the European Commission\'s standard contractual clauses. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
      'The second is Google Ads from Google Ireland Limited. It tells Google which page you visit, along with technical details about your browser and device, and it sets the cookie _gcl_au and, if you came from one of our ads, _gcl_aw. Both are kept for up to 90 days. It can also keep details of the ad click in your browser\'s storage, under the name _gcl_ls. We use it to measure our ads on Google and to show them to people who have visited our pages. Google and MR software I/S are each responsible for their own use of the data, and Google can link the visit to your Google account under its own privacy policy. Google may transfer the data to the United States under the EU-U.S. Data Privacy Framework. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation. We do not use Google Analytics on these pages.',
      'If you choose Only necessary, none of the tags load and nothing is sent to Meta, LinkedIn or Google. You can change your answer at any time with Cookie settings at the bottom of every page. If you withdraw your consent, we remove the cookies and the stored details the tags set on this site and stop loading them.',
    ],
    rights: 'Your rights', rightsText: 'You can ask for access, rectification, erasure and restriction, and you can object. You can complain to the Danish Data Protection Agency, Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Home', title: 'Privacy policy',
  },
  da: {
    lead: 'Denne politik gælder de offentlige sider på mrsoftware.dk og de kampagnemails, som MR software I/S sender via Saley. Afsnittet om de offentlige sider gælder fra 26. december 2026.',
    short: 'Kort fortalt', points: [
      'Vi bruger annoncetags fra Meta, LinkedIn og Google til at måle og vise vores annoncer, men kun hvis du tillader det. Indtil da sætter de offentlige sider ingen cookies og sender ingenting til Meta, LinkedIn eller Google.',
      'Vi sælger ikke dine oplysninger. Forsiden indlæser også et lille script til AI-assistenter, og det sender ingenting.',
      'Hvis du skriver til os på e-mail eller i formularen, bruger vi det, du skriver, til at svare dig.',
      'Vi sender kampagnemails via Saley med dit samtykke. Du kan afmelde dig via linket i hver kampagnemail.',
      `Du kan bede om at se, rette eller slette det, vi har. Skriv til ${contact}.`,
    ],
    site: 'Det offentlige website', siteText: [
      `${company}, Danmark, momsnr. DK46743091, er dataansvarlig for de offentlige sider. Skriv til ${mail}.`,
      'Alle sider indlæser et lille script, der spørger, om du tillader vores annoncetags, og husker dit svar i din browser. Svaret sendes ikke til os eller andre. Forsiden indlæser også et lille script. Det lader en AI-assistent i din egen browser, hvis du bruger en, læse de produkter og kontaktoplysninger, som siden viser. Det gemmer ingenting og sender ingenting til os eller andre. Kontaktsiden indlæser også et lille script, som sender formularen. Ingen sider indlæser andre scripts, medmindre du tillader annoncetags. AI-agenter kan også læse de samme produkter og kontaktoplysninger fra to maskineadresser på websitet, /mcp og /a2a. De svarer ud fra sidens tekst og gemmer intet af det, en agent sender. Hvis du tillod cookies på en tidligere udgave af websitet, kan de stadig ligge i din browser, og du kan slette dem der. Microsoft Azure hoster websitet i Sverige og kan gemme en teknisk forbindelseslog, eksempelvis med den adresse, der blev anmodet om, og tidspunktet. Vi bruger ikke loggen til at genkende tilbagevendende besøgende, og vi sælger den ikke.',
      'Hvis du sender os en e-mail eller formularen, bruger vi navn, e-mailadresse, virksomhed, produkt og besked til at svare dig. Retsgrundlaget er databeskyttelsesforordningens artikel 6, stk. 1, litra b, når beskeden indgår i besvarelsen af din henvendelse, og artikel 6, stk. 1, litra f, når vi opbevarer den længe nok til at følge op. Vi opbevarer den, mens henvendelsen er åben, og sletter den, når vi ikke længere har brug for den til det formål. Du kan bede om sletning på adressen ovenfor.',
    ],
    form: 'Kontaktformularen', formText: [
      'Når du trykker Send, sender din browser det, du har skrevet, direkte til Saley, vores eget salgssystem på saley.mrsoftware.dk. Vi gemmer det dér som en henvendelse, så vi kan svare dig og følge op. Microsoft Azure hoster Saley i Sverige. Når du går i gang med formularen, giver siden Saley besked om at gøre sig klar. Den besked indeholder intet af det, du har skrevet. Siden gemmer ingenting i din browser.',
      'For at ét netværk ikke kan sende en strøm af beskeder, tæller Saley beskederne fra det netværk, du bruger. Saley gemmer kun en kode dannet af den første del af din IP-adresse og erstatter tællingen, når der kommer en besked i en senere time.',
    ],
    whatsappPoint: 'Hvis du skriver til os på WhatsApp, bruger vi dit nummer, dit profilnavn og dine beskeder til at svare dig.',
    whatsappText: 'Hvis du skriver til os på WhatsApp, modtager vi dit telefonnummer, dit profilnavn på WhatsApp og dine beskeder i appen WhatsApp Business, og vi bruger dem til at svare dig. Retsgrundlaget er det samme som for e-mail. Vi opbevarer samtalen, mens henvendelsen er åben, og sletter den fra vores app, når vi ikke længere har brug for den til det formål. WhatsApp Ireland Limited, som er en del af Meta, leverer tjenesten. WhatsApp behandler dine oplysninger efter sin egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA. WhatsApp-knappen på vores forside er kun et link, og WhatsApp modtager ingenting fra vores side, før du klikker på den. Du kan altid skrive en e-mail i stedet.',
    cookies: 'Cookies og annoncetags', cookiesText: [
      'Hvis du vælger Tillad, indlæser alle sider Meta Pixel fra Meta Platforms Ireland Ltd. Den fortæller Meta, hvilken side du besøger, hvilket produkt siden handler om, når du klikker for at skrive en e-mail til os, og når du sender kontaktformularen, og hvilket produkt du valgte i den, sammen med tekniske oplysninger om din browser og enhed. Den sender ikke din e-mail eller andet, du skriver til os. Den sætter cookien _fbp og, hvis du kom fra en af vores annoncer, _fbc. Begge gemmes i op til 90 dage. Den gemmer også en note i din browsers lager om, hvilket website du kom fra og hvornår, under navnene lastExternalReferrer og lastExternalReferrerTime. Vi bruger pixlen til at måle vores annoncer på Facebook og Instagram og til at vise dem til folk, der har besøgt vores sider. Meta kan koble besøget med det, Meta i forvejen ved om dig, for eksempel hvis du er logget ind på Facebook eller Instagram, efter Metas egen privatlivspolitik.',
      'MR software I/S og Meta er fælles dataansvarlige for at indsamle besøget, klikket og det, at du sendte formularen, og videregive det til Meta. Meta er alene ansvarlig for, hvad Meta gør med oplysningerne bagefter. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Meta kan overføre oplysningerne til USA under EU-U.S. Data Privacy Framework.',
      'Hvis du vælger Tillad, indlæser alle sider også Google Tag Manager fra Google Ireland Limited, som starter de to tags herunder. Google modtager din IP-adresse og tekniske oplysninger om din browser, når det indlæses.',
      'Det første er LinkedIn Insight Tag fra LinkedIn Ireland Unlimited Company. Det fortæller LinkedIn, hvilken side du besøger, og hvilken side du kom fra, sammen med din IP-adresse, tidspunktet og tekniske oplysninger om din browser og enhed. Det kan også gemme et id, li_adsId, i din browsers lager eller i en cookie, der gemmes i op til 180 dage. Hvis du kom fra en af vores annoncer på LinkedIn, kan det også sætte cookierne li_fat_id, der gemmes i op til 30 dage, og li_giant, der gemmes i op til 7 dage. LinkedIn sætter også sine egne cookies på linkedin.com. Vi har slået den del af tagget fra, der rapporterer klik og tid på siden.',
      'Vi bruger tagget til at måle vores annoncer på LinkedIn og til at vise dem til folk, der har besøgt vores sider. LinkedIn kan koble besøget med din LinkedIn-profil. Vi ser kun tal for grupper, ikke hvem du er. LinkedIn er selv ansvarlig for sin egen brug af oplysningerne efter LinkedIns egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA, efter EU-Kommissionens standardkontraktbestemmelser. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
      'Det andet er Google Ads fra Google Ireland Limited. Det fortæller Google, hvilken side du besøger, sammen med tekniske oplysninger om din browser og enhed, og det sætter cookien _gcl_au og, hvis du kom fra en af vores annoncer, _gcl_aw. Begge gemmes i op til 90 dage. Det kan også gemme oplysninger om klikket på annoncen i din browsers lager under navnet _gcl_ls. Vi bruger det til at måle vores annoncer på Google og til at vise dem til folk, der har besøgt vores sider. Google og MR software I/S er hver især ansvarlige for deres egen brug af oplysningerne, og Google kan koble besøget med din Google-konto efter Googles egen privatlivspolitik. Google kan overføre oplysningerne til USA under EU-U.S. Data Privacy Framework. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Vi bruger ikke Google Analytics på disse sider.',
      'Hvis du vælger Kun nødvendige, indlæses ingen af dem, og der sendes ingenting til Meta, LinkedIn eller Google. Du kan ændre dit svar når som helst med Cookie-indstillinger nederst på alle sider. Hvis du trækker dit samtykke tilbage, fjerner vi de cookies og gemte oplysninger, de har sat på dette website, og stopper med at indlæse dem.',
    ],
    rights: 'Dine rettigheder', rightsText: 'Du kan bede om indsigt, berigtigelse, sletning og begrænsning, og du kan gøre indsigelse. Du kan klage til Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Forside', title: 'Privatlivspolitik',
  },
};

const productIds = ['tradey', 'producey', 'shippy', 'roady'];
export const agentProductIds = productIds;
export const productNames = { tradey: 'Tradey', producey: 'Producey', shippy: 'Shippy', roady: 'Roady' };
const demoSubject = { en: 'Roady demo', da: 'Roady-demo' };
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
  '@type': 'WebSite', '@id': origin + '/#website', name: 'MR Software', url: origin + '/', inLanguage: ['en', 'da'],
  publisher: { '@id': organizationId },
};
// The trail a page shows above its heading: the front page, then the page itself.
export const breadcrumbs = (locale, name, url) => ({
  '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: privacyCopy[locale].home, item: origin + (locale === 'da' ? '/da/' : '/') },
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

// The public renderer only accepts a complete, explicitly projected bilingual snapshot.
export function validateAzureHomepageContent(snapshot) {
  exactKeys(snapshot, ['version', 'locales'], 'root');
  if (snapshot.version !== 1) throw new Error('Unsupported homepage content version');
  exactKeys(snapshot.locales, ['da', 'en'], 'locales');
  for (const [locale, modules] of Object.entries(snapshot.locales)) {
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
  return snapshot.locales;
}

function navigationHref(href, preview) {
  return preview ? '' : ` href="${href}"`;
}

const teamCopy = {
  en: {
    title: 'The team',
    people: [
      ['Rasmus', 'Product and development', '/assets/images/home/rasmus.jpg'],
      ['Mahad', 'System architecture', '/assets/images/home/mahad.jpg'],
      ['William', 'Sales', ''],
    ],
  },
  da: {
    title: 'Holdet',
    people: [
      ['Rasmus', 'Produkt og udvikling', '/assets/images/home/rasmus.jpg'],
      ['Mahad', 'Systemarkitektur', '/assets/images/home/mahad.jpg'],
      ['William', 'Sælger', ''],
    ],
  },
};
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
  const local = locale === 'da' ? '/da/' : '/';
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
        <a class="button" data-kind="nav" data-variant="outline" data-contact="whatsapp" rel="noreferrer"${navigationHref(whatsapp, preview)}>${copy[locale].whatsapp}</a>
      </p>` : form;
  const team = teamCopy[locale];
  const nav = `<nav class="minimum-nav" aria-label="${locale === 'da' ? 'Hovednavigation' : 'Main navigation'}">
    <details class="minimum-products-menu">
      <summary>${field('products', 'title')}</summary>
      <ul>${productIds.map(id => `<li><a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a></li>`).join('')}
        <li><a${navigationHref(local + '#products', preview)}>${locale === 'da' ? 'Alle produkter' : 'All products'}</a></li></ul>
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
    <section id="hero" class="minimum-hero" data-home-module="hero" aria-labelledby="home-hero-title">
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
  const local = origin + (locale === 'da' ? '/da/' : '/');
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
    `[${copy[locale].alt}](${origin}${locale === 'da' ? '/' : '/da/'}) · [${privacyCopy[locale].title}](${local}privacy-policy/)`,
  ].join('\n\n') + '\n';
}

// What the agent tools read, per page language: the same names, summaries, links and contact text as the page,
// and as js/agent-tools.js reads them from it. The text is plain, never HTML or Markdown.
export const agentCatalogue = (snapshot, { whatsapp = whatsappNumber } = {}) =>
  catalogueOf(validateAzureHomepageContent(snapshot), whatsappLink(whatsapp));
function catalogueOf(home, whatsapp) {
  return Object.fromEntries(Object.keys(copy).map(locale => {
    const modules = home[locale];
    const local = origin + (locale === 'da' ? '/da/' : '/');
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
function renderAgentSkill(whatsapp) {
  return `---
name: ${agentSkill.name}
description: ${agentSkill.description}
---

# MR Software

MR Software is ${company}, Denmark. Its public website is ${origin}/ in English and ${origin}/da/ in Danish.

## Products

Each product has its own page:

${productIds.map(id => `- ${productNames[id]}: ${origin}/products/${id}/ (Danish: ${origin}/da/products/${id}/)`).join('\n')}

## Reading the front page

- Search the public website with the \`search\` tool at https://804a3659-d243-4c08-9233-bdf8c82c2091.search.ai.cloudflare.com/mcp.
- Request ${origin}/ or ${origin}/da/ with \`Accept: text/markdown\` to get the page as Markdown. The same copies are at ${origin}/index.md and ${origin}/da/index.md.
- In a browser that supports WebMCP, the front page offers three read-only tools: \`list_products\`, \`get_product\` and \`get_contact\`.
- The same three tools are on a read-only MCP server at ${origin}/mcp (Streamable HTTP, no sign-in).
- An A2A agent at ${origin}/a2a (A2A 1.0, JSON-RPC) answers a message with the products or the contact details. Its Agent Card is ${origin}/.well-known/agent-card.json.

## Contact

Write to ${contact}${whatsapp ? ', or on WhatsApp: ' + whatsapp : ''}. For a Roady demo, use the subject "${demoSubject.en}". A person can also use the form at ${origin}/contact/ or ${origin}/da/contact/.

## Content signals

${origin}/robots.txt says \`${publicContentSignal}\`. You may use public pages to answer questions. Cite the relevant page in the reader's language. Do not use this content to train models.
`;
}

function minimumPrivacy(locale, source, whatsapp) {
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
  const steps = locale === 'da'
    ? ['Indkøb', 'Lager', 'Logistik', 'Levering', ...productIds.map(id => productNames[id])]
    : ['Purchasing', 'Stock', 'Logistics', 'Delivery', ...productIds.map(id => productNames[id])];
  const row = steps.map(step => `<span>${step}</span>`).join('');
  return `<div class="minimum-motion">
    <input class="minimum-motion-toggle" id="minimum-motion" type="checkbox">
    <label for="minimum-motion">${copy[locale].pauseMotion}</label>
    <div class="minimum-flow" aria-hidden="true"><div class="minimum-flow-track">${row}${row}</div></div>
  </div>`;
}

// heading is HTML; description and jsonLd are plain text and data.
export function page(locale, slug, heading, content, { missing = false, nav = '', script, previewAsset, description, jsonLd } = {}) {
  const local = locale === 'da' ? '/da/' : '/';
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
  <link rel="alternate" hreflang="en" href="${origin}/${suffix}">
  <link rel="alternate" hreflang="da" href="${origin}/da/${suffix}">
  <link rel="alternate" hreflang="x-default" href="${origin}/${suffix}">
  <meta name="description" content="${escapeAttribute(description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="MR Software">
  <meta property="og:locale" content="${locale === 'da' ? 'da_DK' : 'en_GB'}">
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
    <a lang="${locale === 'da' ? 'en' : 'da'}"${navigationHref((locale === 'da' ? '/' : '/da/') + suffix, preview)}>${c.alt}</a>
    ${nav}
  </header>
  ${motionBand(locale)}
  ${content}
  <footer class="minimum-bar minimum-footer"><span>MR Software · Aarhus</span><nav aria-label="${locale === 'da' ? 'Produkter' : 'Products'}">${productIds.map(id => `<a${navigationHref(local + 'products/' + id + '/', preview)}>${productNames[id]}</a>`).join('')}</nav><nav aria-label="${locale === 'da' ? 'Juridisk' : 'Legal'}"><a${navigationHref(local + 'sikkerhed-og-dataprivatliv/', preview)}>${c.security}</a><a${navigationHref(local + 'privacy-policy/', preview)}>${c.privacy}</a>${preview ? '' : `<button type="button" data-mr-button="plain" data-consent="open" hidden>${c.settings}</button>`}</nav></footer>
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
  const home = validateAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return homepage(locale, home[locale], whatsappLink(whatsapp));
}

// Preview is generated without browser actions, never stripped from rendered public HTML.
export function renderAzureHomepagePreview(locale, snapshot, assetUrl, { whatsapp = whatsappNumber } = {}) {
  const home = validateAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale) || typeof assetUrl !== 'function') throw new Error('Unsupported homepage preview');
  return homepage(locale, home[locale], whatsappLink(whatsapp), assetUrl);
}

export function renderAzureHomepageMarkdown(locale, snapshot, { whatsapp = whatsappNumber } = {}) {
  const home = validateAzureHomepageContent(snapshot);
  if (!Object.hasOwn(home, locale)) throw new Error('Unsupported homepage language');
  return renderHomeMarkdown(locale, home[locale], whatsappLink(whatsapp));
}

export async function renderAzureMinimumPages(root, snapshot, { whatsapp: number = whatsappNumber } = {}) {
  const whatsapp = whatsappLink(number);
  const home = validateAzureHomepageContent(snapshot === undefined ? JSON.parse(await readFile(join(root, publicHomeFile), 'utf8')) : snapshot);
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
  for (const [locale, c] of Object.entries(copy)) {
    const prefix = locale === 'da' ? 'da/' : '';
    pages.set(prefix + 'index.html', homepage(locale, home[locale], whatsapp));
    pages.set(prefix + 'index.md', renderHomeMarkdown(locale, home[locale], whatsapp));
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
      const main = slug === 'privacy-policy' ? minimumPrivacy(locale, original, whatsapp) : original
        // The data deletion page is gone; the privacy policy says how to ask for deletion.
        .replace(/Read more about\s+<a href="\/data-deletion\/">data deletion<\/a>/, 'Read more in <a href="/privacy-policy/">the privacy policy</a>')
        .replace(/Læs mere om\s+<a href="\/da\/data-deletion\/">sletning af data<\/a>/, 'Læs mere i <a href="/da/privacy-policy/">privatlivspolitikken</a>')
        // The separate validation artefact is outside the minimum site.
        .replace(/<section>(?:(?!<\/section>)[\s\S])*?<a href="\/(?:da\/)?sikkerhed-og-dataprivatliv\/saadan-validerer-vi-os-selv\/">[\s\S]*?<\/section>/g, '');
      const heading = [c.privacy, c.security][i];
      pages.set(file, page(locale, slug, heading, main, {
        description: descriptions[locale][slug],
        jsonLd: [breadcrumbs(locale, heading.replaceAll('&amp;', '&'), `${origin}/${prefix}${slug}/`)],
      }));
    }
  }
  return pages;
}
