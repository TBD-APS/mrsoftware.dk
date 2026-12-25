import { localeNames } from './azure-locales.mjs';

const company = 'MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C';
const contact = 'wp@mrsoftware.dk';
const mail = `<a href="mailto:${contact}">${contact}</a>`;

export const copy = {
  en: {
    language: 'Language', privacy: 'Privacy', security: 'Security &amp; data privacy', skip: 'Skip to content',
    missing: 'Page not found', missingText: 'The link is old, or the address is mistyped.', home: 'Go to the front page',
    consent: 'Cookies', consentText: 'May we use ad tags from Meta, LinkedIn and Google? They set cookies and tell those companies which pages you visit, and Meta also when you click to email us, so we can measure our ads and show them to you there.',
    consentMore: 'Read more', allow: 'Allow', necessary: 'Only necessary', settings: 'Cookie settings',
    pauseMotion: 'Pause motion', nav: 'Main navigation', allProducts: 'All products', products: 'Products', legal: 'Legal',
  },
  da: {
    language: 'Sprog', privacy: 'Privatliv', security: 'Sikkerhed og dataprivatliv', skip: 'Hop til indhold',
    missing: 'Siden findes ikke', missingText: 'Linket er gammelt, eller adressen er skrevet forkert.', home: 'Gå til forsiden',
    consent: 'Cookies', consentText: 'Må vi bruge annoncetags fra Meta, LinkedIn og Google? De sætter cookies og fortæller de tre virksomheder, hvilke sider du besøger, og Meta også, når du klikker for at skrive til os, så vi kan måle vores annoncer og vise dem til dig dér.',
    consentMore: 'Læs mere', allow: 'Tillad', necessary: 'Kun nødvendige', settings: 'Cookie-indstillinger',
    pauseMotion: 'Sæt bevægelse på pause', nav: 'Hovednavigation', allProducts: 'Alle produkter', products: 'Produkter', legal: 'Juridisk',
  },
  sv: {
    language: 'Språk', privacy: 'Integritet', security: 'Säkerhet och dataskydd', skip: 'Hoppa till innehållet',
    missing: 'Sidan finns inte', missingText: 'Länken är gammal, eller så är adressen felstavad.', home: 'Gå till startsidan',
    consent: 'Cookies', consentText: 'Får vi använda annonstaggar från Meta, LinkedIn och Google? De sätter cookies och berättar för de företagen vilka sidor du besöker, och Meta också när du klickar för att mejla oss, så att vi kan mäta våra annonser och visa dem för dig där.',
    consentMore: 'Läs mer', allow: 'Tillåt', necessary: 'Endast nödvändiga', settings: 'Cookieinställningar',
    pauseMotion: 'Pausa rörelse', nav: 'Huvudnavigering', allProducts: 'Alla produkter', products: 'Produkter', legal: 'Juridik',
  },
  nb: {
    language: 'Språk', privacy: 'Personvern', security: 'Sikkerhet og personvern', skip: 'Hopp til innholdet',
    missing: 'Siden finnes ikke', missingText: 'Lenken er gammel, eller adressen er skrevet feil.', home: 'Gå til forsiden',
    consent: 'Cookies', consentText: 'Kan vi bruke annonsetagger fra Meta, LinkedIn og Google? De setter informasjonskapsler og forteller de selskapene hvilke sider du besøker, og Meta også når du klikker for å sende oss e-post, slik at vi kan måle annonsene våre og vise dem til deg der.',
    consentMore: 'Les mer', allow: 'Tillat', necessary: 'Bare nødvendige', settings: 'Innstillinger for informasjonskapsler',
    pauseMotion: 'Sett bevegelse på pause', nav: 'Hovednavigasjon', allProducts: 'Alle produkter', products: 'Produkter', legal: 'Juridisk',
  },
  de: {
    language: 'Sprache', privacy: 'Datenschutz', security: 'Sicherheit und Datenschutz', skip: 'Zum Inhalt springen',
    missing: 'Seite nicht gefunden', missingText: 'Der Link ist alt, oder die Adresse ist falsch geschrieben.', home: 'Zur Startseite',
    consent: 'Cookies', consentText: 'Dürfen wir Anzeigen-Tags von Meta, LinkedIn und Google verwenden? Sie setzen Cookies und teilen diesen Unternehmen mit, welche Seiten Sie besuchen, und Meta auch, wenn Sie klicken, um uns zu schreiben, damit wir unsere Anzeigen messen und sie Ihnen dort zeigen können.',
    consentMore: 'Mehr erfahren', allow: 'Zulassen', necessary: 'Nur notwendige', settings: 'Cookie-Einstellungen',
    pauseMotion: 'Bewegung pausieren', nav: 'Hauptnavigation', allProducts: 'Alle Produkte', products: 'Produkte', legal: 'Rechtliches',
  },
  fi: {
    language: 'Kieli', privacy: 'Tietosuoja', security: 'Tietoturva ja tietosuoja', skip: 'Siirry sisältöön',
    missing: 'Sivua ei löydy', missingText: 'Linkki on vanha tai osoite on kirjoitettu väärin.', home: 'Siirry etusivulle',
    consent: 'Evästeet', consentText: 'Saammeko käyttää Metan, LinkedInin ja Googlen mainostunnisteita? Ne asettavat evästeitä ja kertovat näille yrityksille, millä sivuilla käyt, ja Meta myös, kun napsautat lähettääksesi meille sähköpostia, jotta voimme mitata mainoksiamme ja näyttää niitä sinulle siellä.',
    consentMore: 'Lue lisää', allow: 'Salli', necessary: 'Vain välttämättömät', settings: 'Evästeasetukset',
    pauseMotion: 'Keskeytä liike', nav: 'Päänavigointi', allProducts: 'Kaikki tuotteet', products: 'Tuotteet', legal: 'Oikeudelliset',
  },
  nl: {
    language: 'Taal', privacy: 'Privacybeleid', security: 'Beveiliging en privacy', skip: 'Ga naar de inhoud',
    missing: 'Pagina niet gevonden', missingText: 'De link is oud, of het adres is verkeerd getypt.', home: 'Ga naar de startpagina',
    consent: 'Cookies', consentText: 'Mogen we advertentietags van Meta, LinkedIn en Google gebruiken? Ze plaatsen cookies en vertellen die bedrijven welke pagina’s je bezoekt, en Meta ook wanneer je klikt om ons te mailen, zodat we onze advertenties kunnen meten en ze daar aan je kunnen tonen.',
    consentMore: 'Lees meer', allow: 'Toestaan', necessary: 'Alleen noodzakelijke', settings: 'Cookie-instellingen',
    pauseMotion: 'Beweging pauzeren', nav: 'Hoofdnavigatie', allProducts: 'Alle producten', products: 'Producten', legal: 'Juridisch',
  },
};

export const descriptions = {
  en: {
    home: 'Software for purchasing, stock, logistics and delivery. Start with one product from MR Software in Aarhus. You do not need the whole package.',
    'privacy-policy': 'How MR Software handles personal data on mrsoftware.dk and in campaign emails: consent to ad tags, email enquiries and your rights.',
    'sikkerhed-og-dataprivatliv': 'How MR Software protects your data: access is closed by default, a person approves important actions, and each customer\'s data is kept apart.',
  },
  da: {
    home: 'Software til indkøb, lager, logistik og levering. Start med ét produkt fra MR Software i Aarhus. I behøver ikke købe hele pakken.',
    'privacy-policy': 'Sådan behandler MR Software persondata på mrsoftware.dk og i kampagnemails: samtykke til annoncetags, henvendelser på e-mail og dine rettigheder.',
    'sikkerhed-og-dataprivatliv': 'Sådan beskytter MR Software dine data: adgang er lukket som standard, en person godkender vigtige handlinger, og hver kundes data holdes adskilt.',
  },
  sv: {
    home: 'Programvara för inköp, lager, logistik och leverans. Börja med en produkt från MR Software i Aarhus. Ni behöver inte hela paketet.',
    'privacy-policy': 'Så hanterar MR Software personuppgifter på mrsoftware.dk och i kampanjmejl: samtycke till annonstaggar, e-postfrågor och dina rättigheter.',
    'sikkerhed-og-dataprivatliv': 'Så skyddar MR Software dina data: åtkomst är stängd som standard, en person godkänner viktiga åtgärder och varje kunds data hålls åtskilda.',
  },
  nb: {
    home: 'Programvare for innkjøp, lager, logistikk og levering. Start med ett produkt fra MR Software i Aarhus. Dere trenger ikke hele pakken.',
    'privacy-policy': 'Slik behandler MR Software personopplysninger på mrsoftware.dk og i kampanje-e-poster: samtykke til annonsetagger, e-posthenvendelser og dine rettigheter.',
    'sikkerhed-og-dataprivatliv': 'Slik beskytter MR Software dataene dine: tilgang er stengt som standard, en person godkjenner viktige handlinger, og hver kundes data holdes atskilt.',
  },
  de: {
    home: 'Software für Einkauf, Lager, Logistik und Lieferung. Starten Sie mit einem Produkt von MR Software in Aarhus. Sie brauchen nicht das ganze Paket.',
    'privacy-policy': 'Wie MR Software personenbezogene Daten auf mrsoftware.dk und in Kampagnen-E-Mails verarbeitet: Einwilligung zu Anzeigen-Tags, E-Mail-Anfragen und Ihre Rechte.',
    'sikkerhed-og-dataprivatliv': 'Wie MR Software Ihre Daten schützt: Zugang ist standardmäßig geschlossen, eine Person genehmigt wichtige Aktionen, Kundendaten bleiben getrennt.',
  },
  fi: {
    home: 'Ohjelmisto ostoihin, varastoon, logistiikkaan ja toimitukseen. Aloita yhdellä MR Softwaren tuotteella Aarhusissa. Et tarvitse koko pakettia.',
    'privacy-policy': 'Miten MR Software käsittelee henkilötietoja sivustolla mrsoftware.dk ja kampanjasähköposteissa: suostumus tunnisteisiin, sähköpostit ja oikeutesi.',
    'sikkerhed-og-dataprivatliv': 'Miten MR Software suojaa tietojasi: pääsy on oletuksena suljettu, henkilö hyväksyy tärkeät toimet, ja kunkin asiakkaan tiedot pidetään erillään.',
  },
  nl: {
    home: 'Software voor inkoop, voorraad, logistiek en levering. Begin met één product van MR Software in Aarhus. Je hebt niet het hele pakket nodig.',
    'privacy-policy': 'Hoe MR Software persoonsgegevens op mrsoftware.dk en in campagne-e-mails verwerkt: toestemming voor advertentietags, e-mailvragen en je rechten.',
    'sikkerhed-og-dataprivatliv': 'Hoe MR Software je gegevens beschermt: toegang is standaard gesloten, een persoon keurt belangrijke acties goed, klantgegevens blijven gescheiden.',
  },
};

export const teamCopy = {
  en: { title: 'The team', people: [['Rasmus', 'Product and development', '/assets/images/home/rasmus.jpg'], ['Mahad', 'System architecture', '/assets/images/home/mahad.jpg'], ['William', 'Sales', '']] },
  da: { title: 'Holdet', people: [['Rasmus', 'Produkt og udvikling', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Systemarkitektur', '/assets/images/home/mahad.jpg'], ['William', 'Sælger', '']] },
  sv: { title: 'Teamet', people: [['Rasmus', 'Produkt och utveckling', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Systemarkitektur', '/assets/images/home/mahad.jpg'], ['William', 'Försäljning', '']] },
  nb: { title: 'Teamet', people: [['Rasmus', 'Produkt og utvikling', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Systemarkitektur', '/assets/images/home/mahad.jpg'], ['William', 'Salg', '']] },
  de: { title: 'Das Team', people: [['Rasmus', 'Produkt und Entwicklung', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Systemarchitektur', '/assets/images/home/mahad.jpg'], ['William', 'Vertrieb', '']] },
  fi: { title: 'Tiimi', people: [['Rasmus', 'Tuote ja kehitys', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Järjestelmäarkkitehtuuri', '/assets/images/home/mahad.jpg'], ['William', 'Myynti', '']] },
  nl: { title: 'Het team', people: [['Rasmus', 'Product en ontwikkeling', '/assets/images/home/rasmus.jpg'], ['Mahad', 'Systeemarchitectuur', '/assets/images/home/mahad.jpg'], ['William', 'Verkoop', '']] },
};

export const heroAlt = {
  en: 'A warehouse colleague straps a carton on the unloading ramp',
  da: 'En lagermedarbejder spænder en kasse fast på læsserampen',
  sv: 'En lagerkollega spänner fast en kartong på lossningsrampen',
  nb: 'En lagerkollega fester en kartong på losserampen',
  de: 'Eine Lagerkraft sichert einen Karton auf der Entladerampe',
  fi: 'Varastotyöntekijä kiinnittää laatikon purkulaiturilla',
  nl: 'Een magazijncollega zet een doos vast op de loshelling',
};
export const proofAlt = {
  en: 'A fictional Workslip case record, with the steps registered on the job',
  da: 'En fiktiv Workslip-sag med de trin, der blev registreret på opgaven',
  sv: 'Ett fiktivt Workslip-ärende med de steg som registrerades på jobbet',
  nb: 'En fiktiv Workslip-sak med trinnene som ble registrert på jobben',
  de: 'Ein fiktiver Workslip-Vorgang mit den Schritten, die bei der Arbeit erfasst wurden',
  fi: 'Kuvitteellinen Workslip-tapaus, jossa työvaiheet on kirjattu tehtävään',
  nl: 'Een fictief Workslip-dossier met de stappen die op de klus zijn vastgelegd',
};
export const demoSubject = {
  en: 'Roady demo', da: 'Roady-demo', sv: 'Roady-demo', nb: 'Roady-demo', de: 'Roady-Demo', fi: 'Roady-demo', nl: 'Roady-demo',
};
export const motionSteps = {
  en: ['Purchasing', 'Stock', 'Logistics', 'Delivery'],
  da: ['Indkøb', 'Lager', 'Logistik', 'Levering'],
  sv: ['Inköp', 'Lager', 'Logistik', 'Leverans'],
  nb: ['Innkjøp', 'Lager', 'Logistikk', 'Levering'],
  de: ['Einkauf', 'Lager', 'Logistik', 'Lieferung'],
  fi: ['Ostot', 'Varasto', 'Logistiikka', 'Toimitus'],
  nl: ['Inkoop', 'Voorraad', 'Logistiek', 'Levering'],
};

export const privacyCopy = {
  en: {
    lead: 'This policy covers the public pages on mrsoftware.dk and campaign emails sent by MR software I/S through Saley. The public-site section applies from 26 December 2026.',
    short: 'In short', points: [
      'We use ad tags from Meta, LinkedIn and Google to measure and show our ads, but only if you allow it. Until you do, the public pages set no cookies and send nothing to Meta, LinkedIn or Google.',
      'We do not sell your information. The front page also loads one small script for AI assistants, and it sends nothing.',
      'If you email us, we use what you send to answer you.',
      'We send Saley campaign emails with your consent. You can unsubscribe using the link in each campaign email.',
      `You can ask to see, correct or delete what we hold. Write to ${contact}.`,
    ],
    site: 'The public website', siteText: [
      `${company}, Denmark, VAT DK46743091, is the controller for the public pages. Write to ${mail}.`,
      'Every page loads one small script that asks whether you allow our ad tags and remembers your answer in your browser. The answer is not sent to us or to anyone else. The front page also loads one small script. It lets an AI assistant in your own browser, if you use one, read the products and contact details that the page shows. It stores nothing and sends nothing to us or to anyone else. No page loads any other script unless you allow the ad tags. AI agents can also read the same products and contact details from two machine addresses on the site, /mcp and /a2a. They answer from the page text and keep nothing that an agent sends. If you allowed cookies on an earlier version of the site, they can still be in your browser, and you can delete them there. Microsoft Azure hosts the site in Sweden and may keep a technical connection log, such as the address requested and the time. We do not use that log to recognise a returning visitor, and we do not sell it.',
      'If you email us, we use the name, email address, company, product and message to answer you. The legal basis is Article 6(1)(b) of the General Data Protection Regulation when the message is part of answering your enquiry, and Article 6(1)(f) when we keep it long enough to follow up. We keep it while the enquiry is open and delete it when we no longer need it for that purpose. You can ask for deletion at the address above.',
    ],
    cookies: 'Cookies and ad tags', cookiesText: [
      'If you choose Allow, every page loads the Meta Pixel from Meta Platforms Ireland Ltd. It tells Meta which page you visit, which product the page is about and when you click a button to email us, along with technical details about your browser and device. It does not send your email or what you write in it. It sets the cookie _fbp and, if you came from one of our ads, _fbc. Both are kept for up to 90 days. We use the pixel to measure our ads on Facebook and Instagram and to show them to people who have visited our pages. Meta can link the visit to what it already knows about you, for example if you are logged in to Facebook or Instagram, under its own privacy policy.',
      'MR software I/S and Meta are joint controllers for collecting the visit and the click on our pages and passing them to Meta. Meta alone is responsible for what it does with the data afterwards. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation. Meta may transfer the data to the United States under the EU-U.S. Data Privacy Framework.',
      'If you choose Allow, every page also loads Google Tag Manager from Google Ireland Limited, which starts the two tags below. Google receives your IP address and technical details about your browser when it is loaded.',
      'The first is the LinkedIn Insight Tag from LinkedIn Ireland Unlimited Company. It tells LinkedIn which page you visit and which page you came from, along with your IP address, the time and technical details about your browser and device. It can also keep an identifier, li_adsId, in your browser\'s storage or in a cookie kept for up to 180 days. If you came from one of our LinkedIn ads, it can also set the cookies li_fat_id, kept for up to 30 days, and li_giant, kept for up to 7 days. LinkedIn also sets its own cookies on linkedin.com. We have switched off the part of the tag that reports clicks and time on the page.',
      'We use the tag to measure our ads on LinkedIn and to show them to people who have visited our pages. LinkedIn can link the visit to your LinkedIn profile. We only see figures for groups, not who you are. LinkedIn is responsible for its own use of the data under its own privacy policy, and it may transfer the data to countries outside the EU, including the United States, under the European Commission\'s standard contractual clauses. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
      'The second is Google Ads from Google Ireland Limited. It tells Google which page you visit, along with technical details about your browser and device, and it sets the cookie _gcl_au and, if you came from one of our ads, _gcl_aw. Both are kept for up to 90 days. It can also keep details of the ad click in your browser\'s storage, under the name _gcl_ls. We use it to measure our ads on Google and to show them to people who have visited our pages. Google and MR software I/S are each responsible for their own use of the data, and Google can link the visit to your Google account under its own privacy policy. Google may transfer the data to the United States. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation. We do not use Google Analytics on these pages.',
      'If you choose Only necessary, none of the tags load and nothing is sent to Meta, LinkedIn or Google. You can change your answer at any time with Cookie settings at the bottom of every page. If you withdraw your consent, we remove the cookies and the stored details the tags set on this site and stop loading them.',
    ],
    rights: 'Your rights', rightsText: 'You can ask for access, rectification, erasure and restriction, and you can object. You can complain to the Danish Data Protection Agency, Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Home', title: 'Privacy policy',
    saley: `<section id="saley-email">
      <h2>Saley campaign emails</h2>
      <p>MR software I/S is the data controller. We use Saley to manage your sign-up and send marketing emails about the MR Software products you have agreed to hear about. We rely on your consent under Article 6(1)(a) of the General Data Protection Regulation. If you sign up using a form, we send a confirmation email and activate your sign-up when you confirm it.</p>
      <p>We use your email address and, when available, your name, company, country and language. This information comes from your sign-up, direct contact with us or a written record of your consent. We may use public business sources for company information. We keep a record of what you agreed to and when, as well as messages sent and delivery results such as whether an email bounced.</p>
      <p>Microsoft Azure hosts the campaign data in Europe. Microsoft Azure Communication Services uses your email address and the message to deliver it and reports its delivery status to us.</p>
      <p>You can withdraw consent at any time using the unsubscribe link in each campaign email. You can also object to the use of your data for direct marketing or ask for access, correction, erasure or restriction by writing to <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. You can complain to Datatilsynet, the Danish Data Protection Agency.</p>
      <p>We keep campaign data for as long as needed to manage your subscription, handle delivery issues or document consent. After an opt-out, we may keep your email address and the date of the opt-out for as long as needed to prevent further marketing. Our legitimate interest in respecting your choice is the basis for keeping that record under Article 6(1)(f) of the regulation.</p>
    </section>`,
  },
  da: {
    lead: 'Denne politik gælder de offentlige sider på mrsoftware.dk og de kampagnemails, som MR software I/S sender via Saley. Afsnittet om de offentlige sider gælder fra 26. december 2026.',
    short: 'Kort fortalt', points: [
      'Vi bruger annoncetags fra Meta, LinkedIn og Google til at måle og vise vores annoncer, men kun hvis du tillader det. Indtil da sætter de offentlige sider ingen cookies og sender ingenting til Meta, LinkedIn eller Google.',
      'Vi sælger ikke dine oplysninger. Forsiden indlæser også et lille script til AI-assistenter, og det sender ingenting.',
      'Hvis du skriver til os, bruger vi det, du sender, til at svare dig.',
      'Vi sender kampagnemails via Saley med dit samtykke. Du kan afmelde dig via linket i hver kampagnemail.',
      `Du kan bede om at se, rette eller slette det, vi har. Skriv til ${contact}.`,
    ],
    site: 'Det offentlige website', siteText: [
      `${company}, Danmark, momsnr. DK46743091, er dataansvarlig for de offentlige sider. Skriv til ${mail}.`,
      'Alle sider indlæser et lille script, der spørger, om du tillader vores annoncetags, og husker dit svar i din browser. Svaret sendes ikke til os eller andre. Forsiden indlæser også et lille script. Det lader en AI-assistent i din egen browser, hvis du bruger en, læse de produkter og kontaktoplysninger, som siden viser. Det gemmer ingenting og sender ingenting til os eller andre. Ingen sider indlæser andre scripts, medmindre du tillader annoncetags. AI-agenter kan også læse de samme produkter og kontaktoplysninger fra to maskineadresser på websitet, /mcp og /a2a. De svarer ud fra sidens tekst og gemmer intet af det, en agent sender. Hvis du tillod cookies på en tidligere udgave af websitet, kan de stadig ligge i din browser, og du kan slette dem der. Microsoft Azure hoster websitet i Sverige og kan gemme en teknisk forbindelseslog, eksempelvis med den adresse, der blev anmodet om, og tidspunktet. Vi bruger ikke loggen til at genkende tilbagevendende besøgende, og vi sælger den ikke.',
      'Hvis du sender os en e-mail, bruger vi navn, e-mailadresse, virksomhed, produkt og besked til at svare dig. Retsgrundlaget er databeskyttelsesforordningens artikel 6, stk. 1, litra b, når beskeden indgår i besvarelsen af din henvendelse, og artikel 6, stk. 1, litra f, når vi opbevarer den længe nok til at følge op. Vi opbevarer den, mens henvendelsen er åben, og sletter den, når vi ikke længere har brug for den til det formål. Du kan bede om sletning på adressen ovenfor.',
    ],
    cookies: 'Cookies og annoncetags', cookiesText: [
      'Hvis du vælger Tillad, indlæser alle sider Meta Pixel fra Meta Platforms Ireland Ltd. Den fortæller Meta, hvilken side du besøger, hvilket produkt siden handler om, og når du klikker på en knap for at skrive til os, sammen med tekniske oplysninger om din browser og enhed. Den sender ikke din e-mail eller det, du skriver i den. Den sætter cookien _fbp og, hvis du kom fra en af vores annoncer, _fbc. Begge gemmes i op til 90 dage. Vi bruger pixlen til at måle vores annoncer på Facebook og Instagram og til at vise dem til folk, der har besøgt vores sider. Meta kan koble besøget med det, Meta i forvejen ved om dig, for eksempel hvis du er logget ind på Facebook eller Instagram, efter Metas egen privatlivspolitik.',
      'MR software I/S og Meta er fælles dataansvarlige for at indsamle besøget og klikket på vores sider og videregive dem til Meta. Meta er alene ansvarlig for, hvad Meta gør med oplysningerne bagefter. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Meta kan overføre oplysningerne til USA under EU-U.S. Data Privacy Framework.',
      'Hvis du vælger Tillad, indlæser alle sider også Google Tag Manager fra Google Ireland Limited, som starter de to tags herunder. Google modtager din IP-adresse og tekniske oplysninger om din browser, når det indlæses.',
      'Det første er LinkedIn Insight Tag fra LinkedIn Ireland Unlimited Company. Det fortæller LinkedIn, hvilken side du besøger, og hvilken side du kom fra, sammen med din IP-adresse, tidspunktet og tekniske oplysninger om din browser og enhed. Det kan også gemme et id, li_adsId, i din browsers lager eller i en cookie, der gemmes i op til 180 dage. Hvis du kom fra en af vores annoncer på LinkedIn, kan det også sætte cookierne li_fat_id, der gemmes i op til 30 dage, og li_giant, der gemmes i op til 7 dage. LinkedIn sætter også sine egne cookies på linkedin.com. Vi har slået den del af tagget fra, der rapporterer klik og tid på siden.',
      'Vi bruger tagget til at måle vores annoncer på LinkedIn og til at vise dem til folk, der har besøgt vores sider. LinkedIn kan koble besøget med din LinkedIn-profil. Vi ser kun tal for grupper, ikke hvem du er. LinkedIn er selv ansvarlig for sin egen brug af oplysningerne efter LinkedIns egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA, efter EU-Kommissionens standardkontraktbestemmelser. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
      'Det andet er Google Ads fra Google Ireland Limited. Det fortæller Google, hvilken side du besøger, sammen med tekniske oplysninger om din browser og enhed, og det sætter cookien _gcl_au og, hvis du kom fra en af vores annoncer, _gcl_aw. Begge gemmes i op til 90 dage. Det kan også gemme oplysninger om klikket på annoncen i din browsers lager under navnet _gcl_ls. Vi bruger det til at måle vores annoncer på Google og til at vise dem til folk, der har besøgt vores sider. Google og MR software I/S er hver især ansvarlige for deres egen brug af oplysningerne, og Google kan koble besøget med din Google-konto efter Googles egen privatlivspolitik. Google kan overføre oplysningerne til USA. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Vi bruger ikke Google Analytics på disse sider.',
      'Hvis du vælger Kun nødvendige, indlæses ingen af dem, og der sendes ingenting til Meta, LinkedIn eller Google. Du kan ændre dit svar når som helst med Cookie-indstillinger nederst på alle sider. Hvis du trækker dit samtykke tilbage, fjerner vi de cookies og gemte oplysninger, de har sat på dette website, og stopper med at indlæse dem.',
    ],
    rights: 'Dine rettigheder', rightsText: 'Du kan bede om indsigt, berigtigelse, sletning og begrænsning, og du kan gøre indsigelse. Du kan klage til Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
    home: 'Forside', title: 'Privatlivspolitik',
    saley: `<section id="saley-email">
      <h2>Kampagnemails via Saley</h2>
      <p>MR software I/S er dataansvarlig. Vi bruger Saley til at administrere din tilmelding og sende markedsføring om de produkter fra MR Software, som du har sagt ja til at høre om. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Hvis du tilmelder dig via en formular, sender vi en bekræftelsesmail og aktiverer din tilmelding, når du har bekræftet den.</p>
      <p>Vi bruger din e-mailadresse og, når vi har oplysningerne, dit navn, din virksomhed, dit land og dit sprog. Oplysningerne kommer fra din tilmelding, din direkte kontakt med os eller en skriftlig registrering af dit samtykke. Vi kan hente virksomhedsoplysninger fra offentlige erhvervskilder. Vi registrerer, hvad du har sagt ja til og hvornår, hvilke mails vi har sendt, og om de eksempelvis blev leveret eller afvist.</p>
      <p>Microsoft Azure opbevarer kampagnedata i Europa. Microsoft Azure Communication Services bruger din e-mailadresse og beskeden til at levere mailen og oplyser os om leveringsstatus.</p>
      <p>Du kan til enhver tid trække dit samtykke tilbage via afmeldingslinket i hver kampagnemail. Du kan også gøre indsigelse mod direkte markedsføring eller bede om indsigt, berigtigelse, sletning eller begrænsning ved at skrive til <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. Du kan klage til Datatilsynet.</p>
      <p>Vi opbevarer kampagnedata, så længe det er nødvendigt for at administrere din tilmelding, håndtere leveringsproblemer eller dokumentere samtykke. Efter en afmelding kan vi beholde din e-mailadresse og datoen for afmeldingen, så længe det er nødvendigt for at undgå at sende dig mere markedsføring. Retsgrundlaget for at gemme afmeldingen er vores legitime interesse i at respektere dit valg efter databeskyttelsesforordningens artikel 6, stk. 1, litra f.</p>
    </section>`,
  },
};

// Remaining locales are filled below so the English and Danish legal text stays the reviewed source.
privacyCopy.sv = {
  lead: 'Den här policyn gäller de offentliga sidorna på mrsoftware.dk och de kampanjmejl som MR software I/S skickar via Saley. Avsnittet om den offentliga webbplatsen gäller från 26 december 2026.',
  short: 'Kort sagt', points: [
    'Vi använder annonstaggar från Meta, LinkedIn och Google för att mäta och visa våra annonser, men bara om du tillåter det. Tills dess sätter de offentliga sidorna inga cookies och skickar ingenting till Meta, LinkedIn eller Google.',
    'Vi säljer inte dina uppgifter. Startsidan laddar också ett litet skript för AI-assistenter, och det skickar ingenting.',
    'Om du mejlar oss använder vi det du skickar för att svara dig.',
    'Vi skickar kampanjmejl via Saley med ditt samtycke. Du kan avsluta prenumerationen via länken i varje kampanjmejl.',
    `Du kan be att få se, rätta eller radera det vi har. Skriv till ${contact}.`,
  ],
  site: 'Den offentliga webbplatsen', siteText: [
    `${company}, Danmark, momsnr. DK46743091, är personuppgiftsansvarig för de offentliga sidorna. Skriv till ${mail}.`,
    'Varje sida laddar ett litet skript som frågar om du tillåter våra annonstaggar och kommer ihåg ditt svar i webbläsaren. Svaret skickas inte till oss eller till någon annan. Startsidan laddar också ett litet skript. Det låter en AI-assistent i din egen webbläsare, om du använder en, läsa de produkter och kontaktuppgifter som sidan visar. Det sparar ingenting och skickar ingenting till oss eller till någon annan. Ingen sida laddar något annat skript om du inte tillåter annonstaggarna. AI-agenter kan också läsa samma produkter och kontaktuppgifter från två maskinadresser på webbplatsen, /mcp och /a2a. De svarar utifrån sidans text och sparar ingenting som en agent skickar. Om du tillät cookies på en tidigare version av webbplatsen kan de fortfarande finnas i webbläsaren, och du kan radera dem där. Microsoft Azure är värd för webbplatsen i Sverige och kan spara en teknisk anslutningslogg, till exempel den begärda adressen och tiden. Vi använder inte loggen för att känna igen en återkommande besökare, och vi säljer den inte.',
    'Om du mejlar oss använder vi namn, e-postadress, företag, produkt och meddelande för att svara dig. Den rättsliga grunden är artikel 6.1 b i dataskyddsförordningen när meddelandet ingår i att besvara din förfrågan, och artikel 6.1 f när vi sparar det tillräckligt länge för att följa upp. Vi sparar det medan förfrågan är öppen och raderar det när vi inte längre behöver det för det ändamålet. Du kan be om radering på adressen ovan.',
  ],
  cookies: 'Cookies och annonstaggar', cookiesText: [
    'Om du väljer Tillåt laddar varje sida Meta Pixel från Meta Platforms Ireland Ltd. Den berättar för Meta vilken sida du besöker, vilken produkt sidan handlar om och när du klickar på en knapp för att mejla oss, tillsammans med tekniska uppgifter om din webbläsare och enhet. Den skickar inte din e-post eller det du skriver i den. Den sätter cookien _fbp och, om du kom från en av våra annonser, _fbc. Båda sparas i upp till 90 dagar. Vi använder pixeln för att mäta våra annonser på Facebook och Instagram och för att visa dem för personer som har besökt våra sidor. Meta kan koppla besöket till det Meta redan vet om dig, till exempel om du är inloggad på Facebook eller Instagram, enligt Metas egen integritetspolicy.',
    'MR software I/S och Meta är gemensamt personuppgiftsansvariga för att samla in besöket och klicket på våra sidor och lämna dem till Meta. Meta ensam ansvarar för vad Meta gör med uppgifterna efteråt. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen. Meta kan föra över uppgifterna till USA enligt EU-U.S. Data Privacy Framework.',
    'Om du väljer Tillåt laddar varje sida också Google Tag Manager från Google Ireland Limited, som startar de två taggarna nedan. Google tar emot din IP-adress och tekniska uppgifter om din webbläsare när den laddas.',
    'Den första är LinkedIn Insight Tag från LinkedIn Ireland Unlimited Company. Den berättar för LinkedIn vilken sida du besöker och vilken sida du kom från, tillsammans med din IP-adress, tiden och tekniska uppgifter om din webbläsare och enhet. Den kan också spara en identifierare, li_adsId, i webbläsarens lagring eller i en cookie som sparas i upp till 180 dagar. Om du kom från en av våra LinkedIn-annonser kan den också sätta cookierna li_fat_id, som sparas i upp till 30 dagar, och li_giant, som sparas i upp till 7 dagar. LinkedIn sätter också egna cookies på linkedin.com. Vi har stängt av den del av taggen som rapporterar klick och tid på sidan.',
    'Vi använder taggen för att mäta våra annonser på LinkedIn och för att visa dem för personer som har besökt våra sidor. LinkedIn kan koppla besöket till din LinkedIn-profil. Vi ser bara siffror för grupper, inte vem du är. LinkedIn ansvarar för sin egen användning av uppgifterna enligt sin egen integritetspolicy och kan föra över dem till länder utanför EU, inklusive USA, enligt Europeiska kommissionens standardavtalsklausuler. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen.',
    'Den andra är Google Ads från Google Ireland Limited. Den berättar för Google vilken sida du besöker, tillsammans med tekniska uppgifter om din webbläsare och enhet, och den sätter cookien _gcl_au och, om du kom från en av våra annonser, _gcl_aw. Båda sparas i upp till 90 dagar. Den kan också spara uppgifter om annonsklicket i webbläsarens lagring under namnet _gcl_ls. Vi använder den för att mäta våra annonser på Google och för att visa dem för personer som har besökt våra sidor. Google och MR software I/S ansvarar var för sig för sin egen användning av uppgifterna, och Google kan koppla besöket till ditt Google-konto enligt Googles egen integritetspolicy. Google kan föra över uppgifterna till USA. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen. Vi använder inte Google Analytics på de här sidorna.',
    'Om du väljer Endast nödvändiga laddas inga av taggarna och ingenting skickas till Meta, LinkedIn eller Google. Du kan ändra ditt svar när som helst med Cookieinställningar längst ned på varje sida. Om du återkallar ditt samtycke tar vi bort de cookies och sparade uppgifter som taggarna har satt på den här webbplatsen och slutar ladda dem.',
  ],
  rights: 'Dina rättigheter', rightsText: 'Du kan begära tillgång, rättelse, radering och begränsning, och du kan invända. Du kan klaga till Datatilsynet, den danska dataskyddsmyndigheten, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
  home: 'Startsida', title: 'Integritetspolicy',
  saley: `<section id="saley-email">
      <h2>Kampanjmejl via Saley</h2>
      <p>MR software I/S är personuppgiftsansvarig. Vi använder Saley för att hantera din anmälan och skicka marknadsföringsmejl om de produkter från MR Software som du har gått med på att höra om. Vi förlitar oss på ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen. Om du anmäler dig via ett formulär skickar vi ett bekräftelsemejl och aktiverar din anmälan när du bekräftar den.</p>
      <p>Vi använder din e-postadress och, när vi har uppgifterna, ditt namn, ditt företag, ditt land och ditt språk. Uppgifterna kommer från din anmälan, din direkta kontakt med oss eller en skriftlig registrering av ditt samtycke. Vi kan hämta företagsuppgifter från offentliga näringslivskällor. Vi sparar vad du har gått med på och när, vilka mejl vi har skickat och leveransresultat, till exempel om ett mejl studsade.</p>
      <p>Microsoft Azure lagrar kampanjdata i Europa. Microsoft Azure Communication Services använder din e-postadress och meddelandet för att leverera det och rapporterar leveransstatus till oss.</p>
      <p>Du kan när som helst återkalla samtycket via avregistreringslänken i varje kampanjmejl. Du kan också invända mot att dina uppgifter används för direktmarknadsföring eller begära tillgång, rättelse, radering eller begränsning genom att skriva till <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. Du kan klaga till Datatilsynet, den danska dataskyddsmyndigheten.</p>
      <p>Vi sparar kampanjdata så länge det behövs för att hantera din prenumeration, hantera leveransproblem eller dokumentera samtycke. Efter en avregistrering kan vi behålla din e-postadress och datumet för avregistreringen så länge det behövs för att förhindra fortsatt marknadsföring. Vårt berättigade intresse av att respektera ditt val är grunden för att spara den uppgiften enligt artikel 6.1 f i förordningen.</p>
    </section>`,
};

privacyCopy.nb = {
  lead: 'Denne policyen gjelder de offentlige sidene på mrsoftware.dk og kampanje-e-postene som MR software I/S sender via Saley. Avsnittet om det offentlige nettstedet gjelder fra 26. desember 2026.',
  short: 'Kort fortalt', points: [
    'Vi bruker annonsetagger fra Meta, LinkedIn og Google for å måle og vise annonsene våre, men bare hvis du tillater det. Inntil da setter de offentlige sidene ingen informasjonskapsler og sender ingenting til Meta, LinkedIn eller Google.',
    'Vi selger ikke opplysningene dine. Forsiden laster også et lite skript for AI-assistenter, og det sender ingenting.',
    'Hvis du sender oss e-post, bruker vi det du sender til å svare deg.',
    'Vi sender kampanje-e-poster via Saley med ditt samtykke. Du kan melde deg av via lenken i hver kampanje-e-post.',
    `Du kan be om å se, rette eller slette det vi har. Skriv til ${contact}.`,
  ],
  site: 'Det offentlige nettstedet', siteText: [
    `${company}, Danmark, mva. DK46743091, er behandlingsansvarlig for de offentlige sidene. Skriv til ${mail}.`,
    'Hver side laster et lite skript som spør om du tillater annonsetaggene våre og husker svaret ditt i nettleseren. Svaret sendes ikke til oss eller til noen andre. Forsiden laster også et lite skript. Det lar en AI-assistent i din egen nettleser, hvis du bruker en, lese produktene og kontaktopplysningene som siden viser. Det lagrer ingenting og sender ingenting til oss eller til noen andre. Ingen side laster noe annet skript med mindre du tillater annonsetaggene. AI-agenter kan også lese de samme produktene og kontaktopplysningene fra to maskinadresser på nettstedet, /mcp og /a2a. De svarer ut fra sidens tekst og lagrer ingenting som en agent sender. Hvis du tillot informasjonskapsler på en tidligere versjon av nettstedet, kan de fortsatt ligge i nettleseren, og du kan slette dem der. Microsoft Azure er vert for nettstedet i Sverige og kan lagre en teknisk tilkoblingslogg, for eksempel adressen som ble forespurt og tidspunktet. Vi bruker ikke loggen til å gjenkjenne en tilbakevendende besøkende, og vi selger den ikke.',
    'Hvis du sender oss e-post, bruker vi navn, e-postadresse, selskap, produkt og melding til å svare deg. Rettsgrunnlaget er personvernforordningens artikkel 6 nr. 1 bokstav b når meldingen inngår i å besvare henvendelsen din, og artikkel 6 nr. 1 bokstav f når vi tar vare på den lenge nok til å følge opp. Vi tar vare på den mens henvendelsen er åpen og sletter den når vi ikke lenger trenger den til det formålet. Du kan be om sletting på adressen ovenfor.',
  ],
  cookies: 'Informasjonskapsler og annonsetagger', cookiesText: [
    'Hvis du velger Tillat, laster hver side Meta Pixel fra Meta Platforms Ireland Ltd. Den forteller Meta hvilken side du besøker, hvilket produkt siden handler om og når du klikker på en knapp for å sende oss e-post, sammen med tekniske opplysninger om nettleseren og enheten din. Den sender ikke e-posten din eller det du skriver i den. Den setter informasjonskapselen _fbp og, hvis du kom fra en av annonsene våre, _fbc. Begge lagres i opptil 90 dager. Vi bruker pikselen til å måle annonsene våre på Facebook og Instagram og til å vise dem til personer som har besøkt sidene våre. Meta kan knytte besøket til det Meta allerede vet om deg, for eksempel hvis du er logget inn på Facebook eller Instagram, etter Metas egen personvernerklæring.',
    'MR software I/S og Meta er felles behandlingsansvarlige for å samle inn besøket og klikket på sidene våre og gi dem videre til Meta. Meta alene er ansvarlig for hva Meta gjør med opplysningene etterpå. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a. Meta kan overføre opplysningene til USA etter EU-U.S. Data Privacy Framework.',
    'Hvis du velger Tillat, laster hver side også Google Tag Manager fra Google Ireland Limited, som starter de to taggene nedenfor. Google mottar IP-adressen din og tekniske opplysninger om nettleseren din når den lastes.',
    'Den første er LinkedIn Insight Tag fra LinkedIn Ireland Unlimited Company. Den forteller LinkedIn hvilken side du besøker og hvilken side du kom fra, sammen med IP-adressen din, tidspunktet og tekniske opplysninger om nettleseren og enheten din. Den kan også lagre en identifikator, li_adsId, i nettleserens lager eller i en informasjonskapsel som lagres i opptil 180 dager. Hvis du kom fra en av LinkedIn-annonsene våre, kan den også sette informasjonskapslene li_fat_id, som lagres i opptil 30 dager, og li_giant, som lagres i opptil 7 dager. LinkedIn setter også egne informasjonskapsler på linkedin.com. Vi har slått av den delen av taggen som rapporterer klikk og tid på siden.',
    'Vi bruker taggen til å måle annonsene våre på LinkedIn og til å vise dem til personer som har besøkt sidene våre. LinkedIn kan knytte besøket til LinkedIn-profilen din. Vi ser bare tall for grupper, ikke hvem du er. LinkedIn er ansvarlig for sin egen bruk av opplysningene etter sin egen personvernerklæring, og kan overføre dem til land utenfor EU, inkludert USA, etter EU-kommisjonens standard personvernbestemmelser. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a.',
    'Den andre er Google Ads fra Google Ireland Limited. Den forteller Google hvilken side du besøker, sammen med tekniske opplysninger om nettleseren og enheten din, og den setter informasjonskapselen _gcl_au og, hvis du kom fra en av annonsene våre, _gcl_aw. Begge lagres i opptil 90 dager. Den kan også lagre opplysninger om annonseklikket i nettleserens lager under navnet _gcl_ls. Vi bruker den til å måle annonsene våre på Google og til å vise dem til personer som har besøkt sidene våre. Google og MR software I/S er hver for seg ansvarlige for sin egen bruk av opplysningene, og Google kan knytte besøket til Google-kontoen din etter Googles egen personvernerklæring. Google kan overføre opplysningene til USA. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a. Vi bruker ikke Google Analytics på disse sidene.',
    'Hvis du velger Bare nødvendige, lastes ingen av taggene, og ingenting sendes til Meta, LinkedIn eller Google. Du kan endre svaret når som helst med Innstillinger for informasjonskapsler nederst på hver side. Hvis du trekker tilbake samtykket, fjerner vi informasjonskapslene og de lagrede opplysningene taggene har satt på dette nettstedet, og slutter å laste dem.',
  ],
  rights: 'Dine rettigheter', rightsText: 'Du kan be om innsyn, retting, sletting og begrensning, og du kan protestere. Du kan klage til Datatilsynet, den danske datatilsynsmyndigheten, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
  home: 'Forside', title: 'Personvernerklæring',
  saley: `<section id="saley-email">
      <h2>Kampanje-e-poster via Saley</h2>
      <p>MR software I/S er behandlingsansvarlig. Vi bruker Saley til å administrere påmeldingen din og sende markedsføringse-poster om de produktene fra MR Software som du har sagt ja til å høre om. Vi bygger på ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a. Hvis du melder deg på via et skjema, sender vi en bekreftelses-e-post og aktiverer påmeldingen når du bekrefter den.</p>
      <p>Vi bruker e-postadressen din og, når vi har opplysningene, navnet ditt, selskapet ditt, landet ditt og språket ditt. Opplysningene kommer fra påmeldingen din, direkte kontakt med oss eller en skriftlig registrering av samtykket ditt. Vi kan hente selskapsopplysninger fra offentlige næringskilder. Vi registrerer hva du har sagt ja til og når, hvilke e-poster vi har sendt, og leveringsresultater, for eksempel om en e-post ble avvist.</p>
      <p>Microsoft Azure lagrer kampanjedata i Europa. Microsoft Azure Communication Services bruker e-postadressen din og meldingen til å levere den og rapporterer leveringsstatus til oss.</p>
      <p>Du kan når som helst trekke tilbake samtykket via avmeldingslenken i hver kampanje-e-post. Du kan også protestere mot at opplysningene dine brukes til direkte markedsføring, eller be om innsyn, retting, sletting eller begrensning ved å skrive til <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. Du kan klage til Datatilsynet, den danske datatilsynsmyndigheten.</p>
      <p>Vi tar vare på kampanjedata så lenge det trengs for å administrere abonnementet ditt, håndtere leveringsproblemer eller dokumentere samtykke. Etter en avmelding kan vi beholde e-postadressen din og datoen for avmeldingen så lenge det trengs for å hindre mer markedsføring. Vår berettigede interesse i å respektere valget ditt er grunnlaget for å lagre den opplysningen etter personvernforordningens artikkel 6 nr. 1 bokstav f.</p>
    </section>`,
};

privacyCopy.de = {
  lead: 'Diese Richtlinie gilt für die öffentlichen Seiten auf mrsoftware.dk und für Kampagnen-E-Mails, die MR software I/S über Saley versendet. Der Abschnitt zur öffentlichen Website gilt ab dem 26. Dezember 2026.',
  short: 'Kurz gesagt', points: [
    'Wir verwenden Anzeigen-Tags von Meta, LinkedIn und Google, um unsere Anzeigen zu messen und zu zeigen, aber nur, wenn Sie das zulassen. Bis dahin setzen die öffentlichen Seiten keine Cookies und senden nichts an Meta, LinkedIn oder Google.',
    'Wir verkaufen Ihre Angaben nicht. Die Startseite lädt außerdem ein kleines Skript für KI-Assistenten, und es sendet nichts.',
    'Wenn Sie uns schreiben, verwenden wir das, was Sie senden, um Ihnen zu antworten.',
    'Wir senden Saley-Kampagnen-E-Mails mit Ihrer Einwilligung. Sie können sich über den Link in jeder Kampagnen-E-Mail abmelden.',
    `Sie können verlangen, einzusehen, zu berichtigen oder zu löschen, was wir speichern. Schreiben Sie an ${contact}.`,
  ],
  site: 'Die öffentliche Website', siteText: [
    `${company}, Dänemark, USt-IdNr. DK46743091, ist Verantwortlicher für die öffentlichen Seiten. Schreiben Sie an ${mail}.`,
    'Jede Seite lädt ein kleines Skript, das fragt, ob Sie unsere Anzeigen-Tags zulassen, und Ihre Antwort im Browser speichert. Die Antwort wird weder an uns noch an jemand anderen gesendet. Die Startseite lädt außerdem ein kleines Skript. Es lässt einen KI-Assistenten in Ihrem eigenen Browser, falls Sie einen verwenden, die Produkte und Kontaktdaten lesen, die die Seite zeigt. Es speichert nichts und sendet nichts an uns oder an jemand anderen. Keine Seite lädt ein anderes Skript, außer Sie lassen die Anzeigen-Tags zu. KI-Agenten können dieselben Produkte und Kontaktdaten auch von zwei Maschinenadressen der Website lesen, /mcp und /a2a. Sie antworten aus dem Seitentext und behalten nichts, was ein Agent sendet. Wenn Sie Cookies auf einer früheren Version der Website zugelassen haben, können sie noch in Ihrem Browser liegen, und Sie können sie dort löschen. Microsoft Azure hostet die Website in Schweden und kann ein technisches Verbindungsprotokoll führen, etwa die angeforderte Adresse und die Uhrzeit. Wir verwenden dieses Protokoll nicht, um wiederkehrende Besucher zu erkennen, und wir verkaufen es nicht.',
    'Wenn Sie uns schreiben, verwenden wir Name, E-Mail-Adresse, Unternehmen, Produkt und Nachricht, um Ihnen zu antworten. Rechtsgrundlage ist Artikel 6 Absatz 1 Buchstabe b der Datenschutz-Grundverordnung, wenn die Nachricht Teil der Beantwortung Ihrer Anfrage ist, und Artikel 6 Absatz 1 Buchstabe f, wenn wir sie lange genug aufbewahren, um nachzufassen. Wir bewahren sie auf, solange die Anfrage offen ist, und löschen sie, wenn wir sie für diesen Zweck nicht mehr brauchen. Sie können die Löschung unter der oben genannten Adresse verlangen.',
  ],
  cookies: 'Cookies und Anzeigen-Tags', cookiesText: [
    'Wenn Sie Zulassen wählen, lädt jede Seite das Meta-Pixel von Meta Platforms Ireland Ltd. Es teilt Meta mit, welche Seite Sie besuchen, um welches Produkt es auf der Seite geht und wann Sie auf eine Schaltfläche klicken, um uns zu schreiben, zusammen mit technischen Angaben zu Browser und Gerät. Es sendet nicht Ihre E-Mail und nicht, was Sie darin schreiben. Es setzt das Cookie _fbp und, wenn Sie von einer unserer Anzeigen kamen, _fbc. Beide werden bis zu 90 Tage gespeichert. Wir verwenden das Pixel, um unsere Anzeigen auf Facebook und Instagram zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. Meta kann den Besuch mit dem verknüpfen, was Meta bereits über Sie weiß, zum Beispiel wenn Sie bei Facebook oder Instagram angemeldet sind, nach Metas eigener Datenschutzrichtlinie.',
    'MR software I/S und Meta sind gemeinsam Verantwortliche dafür, den Besuch und den Klick auf unseren Seiten zu erfassen und an Meta weiterzugeben. Meta allein ist verantwortlich für das, was Meta danach mit den Daten tut. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung. Meta kann die Daten in die USA übermitteln, nach dem EU-U.S. Data Privacy Framework.',
    'Wenn Sie Zulassen wählen, lädt jede Seite außerdem Google Tag Manager von Google Ireland Limited, der die beiden Tags unten startet. Google erhält Ihre IP-Adresse und technische Angaben zu Ihrem Browser, wenn er geladen wird.',
    'Das erste ist das LinkedIn Insight Tag von LinkedIn Ireland Unlimited Company. Es teilt LinkedIn mit, welche Seite Sie besuchen und von welcher Seite Sie kamen, zusammen mit Ihrer IP-Adresse, der Uhrzeit und technischen Angaben zu Browser und Gerät. Es kann außerdem eine Kennung, li_adsId, im Speicher Ihres Browsers oder in einem Cookie speichern, das bis zu 180 Tage gilt. Wenn Sie von einer unserer LinkedIn-Anzeigen kamen, kann es außerdem die Cookies li_fat_id, gespeichert bis zu 30 Tage, und li_giant, gespeichert bis zu 7 Tage, setzen. LinkedIn setzt außerdem eigene Cookies auf linkedin.com. Wir haben den Teil des Tags abgeschaltet, der Klicks und Verweildauer auf der Seite meldet.',
    'Wir verwenden das Tag, um unsere Anzeigen auf LinkedIn zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. LinkedIn kann den Besuch mit Ihrem LinkedIn-Profil verknüpfen. Wir sehen nur Zahlen für Gruppen, nicht wer Sie sind. LinkedIn ist für die eigene Nutzung der Daten nach der eigenen Datenschutzrichtlinie verantwortlich und kann sie in Länder außerhalb der EU übermitteln, einschließlich der USA, nach den Standardvertragsklauseln der Europäischen Kommission. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung.',
    'Das zweite ist Google Ads von Google Ireland Limited. Es teilt Google mit, welche Seite Sie besuchen, zusammen mit technischen Angaben zu Browser und Gerät, und setzt das Cookie _gcl_au und, wenn Sie von einer unserer Anzeigen kamen, _gcl_aw. Beide werden bis zu 90 Tage gespeichert. Es kann außerdem Angaben zum Anzeigenklick im Speicher Ihres Browsers unter dem Namen _gcl_ls speichern. Wir verwenden es, um unsere Anzeigen bei Google zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. Google und MR software I/S sind jeweils für die eigene Nutzung der Daten verantwortlich, und Google kann den Besuch mit Ihrem Google-Konto verknüpfen, nach Googles eigener Datenschutzrichtlinie. Google kann die Daten in die USA übermitteln. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung. Wir verwenden Google Analytics auf diesen Seiten nicht.',
    'Wenn Sie Nur notwendige wählen, wird keines der Tags geladen und nichts an Meta, LinkedIn oder Google gesendet. Sie können Ihre Antwort jederzeit über Cookie-Einstellungen am Fuß jeder Seite ändern. Wenn Sie Ihre Einwilligung widerrufen, entfernen wir die Cookies und gespeicherten Angaben, die die Tags auf dieser Website gesetzt haben, und laden sie nicht mehr.',
  ],
  rights: 'Ihre Rechte', rightsText: 'Sie können Auskunft, Berichtigung, Löschung und Einschränkung verlangen und Widerspruch einlegen. Sie können sich bei der dänischen Datenschutzbehörde Datatilsynet beschweren, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
  home: 'Startseite', title: 'Datenschutzerklärung',
  saley: `<section id="saley-email">
      <h2>Kampagnen-E-Mails über Saley</h2>
      <p>MR software I/S ist Verantwortlicher. Wir verwenden Saley, um Ihre Anmeldung zu verwalten und Marketing-E-Mails zu den Produkten von MR Software zu senden, über die Sie informiert werden möchten. Wir stützen uns auf Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung. Wenn Sie sich über ein Formular anmelden, senden wir eine Bestätigungs-E-Mail und aktivieren Ihre Anmeldung, wenn Sie sie bestätigen.</p>
      <p>Wir verwenden Ihre E-Mail-Adresse und, soweit vorhanden, Ihren Namen, Ihr Unternehmen, Ihr Land und Ihre Sprache. Diese Angaben stammen aus Ihrer Anmeldung, aus direktem Kontakt mit uns oder aus einer schriftlichen Aufzeichnung Ihrer Einwilligung. Wir können Unternehmensangaben aus öffentlichen Geschäftsquellen verwenden. Wir speichern, wozu Sie zugestimmt haben und wann, welche Nachrichten gesendet wurden und Zustellergebnisse, etwa ob eine E-Mail unzustellbar war.</p>
      <p>Microsoft Azure hostet die Kampagnendaten in Europa. Microsoft Azure Communication Services verwendet Ihre E-Mail-Adresse und die Nachricht, um sie zuzustellen, und meldet uns den Zustellstatus.</p>
      <p>Sie können die Einwilligung jederzeit über den Abmeldelink in jeder Kampagnen-E-Mail widerrufen. Sie können außerdem der Nutzung Ihrer Daten für Direktwerbung widersprechen oder Auskunft, Berichtigung, Löschung oder Einschränkung verlangen, indem Sie an <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a> schreiben. Sie können sich bei Datatilsynet, der dänischen Datenschutzbehörde, beschweren.</p>
      <p>Wir bewahren Kampagnendaten so lange auf, wie es nötig ist, um Ihr Abonnement zu verwalten, Zustellprobleme zu behandeln oder die Einwilligung nachzuweisen. Nach einer Abmeldung können wir Ihre E-Mail-Adresse und das Datum der Abmeldung so lange aufbewahren, wie es nötig ist, um weitere Werbung zu verhindern. Unser berechtigtes Interesse, Ihre Wahl zu achten, ist die Grundlage für diese Aufzeichnung nach Artikel 6 Absatz 1 Buchstabe f der Verordnung.</p>
    </section>`,
};

privacyCopy.fi = {
  lead: 'Tämä käytäntö koskee sivuston mrsoftware.dk julkisia sivuja ja kampanjasähköposteja, joita MR software I/S lähettää Saleyn kautta. Julkista sivustoa koskeva osio on voimassa 26. joulukuuta 2026 alkaen.',
  short: 'Lyhyesti', points: [
    'Käytämme Metan, LinkedInin ja Googlen mainostunnisteita mainostemme mittaamiseen ja näyttämiseen, mutta vain jos sallit sen. Siihen asti julkiset sivut eivät aseta evästeitä eivätkä lähetä mitään Metalle, LinkedInille tai Googlelle.',
    'Emme myy tietojasi. Etusivu lataa myös pienen skriptin tekoälyavustajia varten, eikä se lähetä mitään.',
    'Jos lähetät meille sähköpostia, käytämme lähettämääsi sisältöä vastataksemme sinulle.',
    'Lähetämme Saley-kampanjasähköposteja suostumuksellasi. Voit peruuttaa tilauksen kunkin kampanjasähköpostin linkistä.',
    `Voit pyytää näkemään, oikaisemaan tai poistamaan hallussamme olevat tiedot. Kirjoita osoitteeseen ${contact}.`,
  ],
  site: 'Julkinen sivusto', siteText: [
    `${company}, Tanska, ALV-nro DK46743091, on julkisten sivujen rekisterinpitäjä. Kirjoita osoitteeseen ${mail}.`,
    'Jokainen sivu lataa pienen skriptin, joka kysyy, sallitko mainostunnisteemme, ja muistaa vastauksesi selaimessasi. Vastausta ei lähetetä meille eikä kenellekään muulle. Etusivu lataa myös pienen skriptin. Se antaa oman selaimesi tekoälyavustajan, jos käytät sellaista, lukea tuotteet ja yhteystiedot, jotka sivu näyttää. Se ei tallenna mitään eikä lähetä mitään meille eikä kenellekään muulle. Mikään sivu ei lataa muuta skriptiä, ellet salli mainostunnisteita. Tekoälyagentit voivat lukea samat tuotteet ja yhteystiedot myös sivuston kahdesta koneosoitteesta, /mcp ja /a2a. Ne vastaavat sivun tekstin perusteella eivätkä säilytä mitään, mitä agentti lähettää. Jos sallit evästeet sivuston aiemmassa versiossa, ne voivat yhä olla selaimessasi, ja voit poistaa ne sieltä. Microsoft Azure isännöi sivustoa Ruotsissa ja voi pitää teknistä yhteyslokia, kuten pyydettyä osoitetta ja aikaa. Emme käytä lokia palaavan kävijän tunnistamiseen, emmekä myy sitä.',
    'Jos lähetät meille sähköpostia, käytämme nimeä, sähköpostiosoitetta, yritystä, tuotetta ja viestiä vastataksemme sinulle. Oikeusperuste on yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan b alakohta, kun viesti liittyy kyselyysi vastaamiseen, ja 6 artiklan 1 kohdan f alakohta, kun säilytämme sitä tarpeeksi kauan seurantaa varten. Säilytämme sitä, kun kysely on avoin, ja poistamme sen, kun emme enää tarvitse sitä tähän tarkoitukseen. Voit pyytää poistoa yllä olevasta osoitteesta.',
  ],
  cookies: 'Evästeet ja mainostunnisteet', cookiesText: [
    'Jos valitset Salli, jokainen sivu lataa Meta Pixelin, jonka tarjoaa Meta Platforms Ireland Ltd. Se kertoo Metalle, millä sivulla käyt, mistä tuotteesta sivu kertoo ja milloin napsautat painiketta lähettääksesi meille sähköpostia, sekä teknisiä tietoja selaimestasi ja laitteestasi. Se ei lähetä sähköpostiasi eikä sitä, mitä siihen kirjoitat. Se asettaa evästeen _fbp ja, jos tulit jostakin mainoksestamme, evästeen _fbc. Molempia säilytetään enintään 90 päivää. Käytämme pikseliä mainostemme mittaamiseen Facebookissa ja Instagramissa ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. Meta voi yhdistää käynnin siihen, mitä Meta jo tietää sinusta, esimerkiksi jos olet kirjautunut Facebookiin tai Instagramiin, Metan oman tietosuojakäytännön mukaisesti.',
    'MR software I/S ja Meta ovat yhteisrekisterinpitäjiä käynnin ja napsautuksen keräämisessä sivuillamme ja niiden välittämisessä Metalle. Meta yksin vastaa siitä, mitä Meta tekee tiedoilla sen jälkeen. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla. Meta voi siirtää tiedot Yhdysvaltoihin EU-U.S. Data Privacy Frameworkin mukaisesti.',
    'Jos valitset Salli, jokainen sivu lataa myös Google Tag Managerin, jonka tarjoaa Google Ireland Limited ja joka käynnistää alla olevat kaksi tunnistetta. Google saa IP-osoitteesi ja teknisiä tietoja selaimestasi, kun se ladataan.',
    'Ensimmäinen on LinkedIn Insight Tag, jonka tarjoaa LinkedIn Ireland Unlimited Company. Se kertoo LinkedInille, millä sivulla käyt ja miltä sivulta tulit, sekä IP-osoitteesi, ajan ja teknisiä tietoja selaimestasi ja laitteestasi. Se voi myös säilyttää tunnisteen li_adsId selaimesi tallennustilassa tai evästeessä, jota säilytetään enintään 180 päivää. Jos tulit jostakin LinkedIn-mainoksestamme, se voi myös asettaa evästeet li_fat_id, jota säilytetään enintään 30 päivää, ja li_giant, jota säilytetään enintään 7 päivää. LinkedIn asettaa myös omia evästeitään sivustolla linkedin.com. Olemme kytkeneet pois tunnisteen osan, joka raportoi napsautukset ja sivulla vietetyn ajan.',
    'Käytämme tunnistetta mainostemme mittaamiseen LinkedInissä ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. LinkedIn voi yhdistää käynnin LinkedIn-profiiliisi. Näemme vain ryhmäkohtaisia lukuja, emme sitä, kuka olet. LinkedIn vastaa tietojen omasta käytöstään oman tietosuojakäytäntönsä mukaisesti ja voi siirtää niitä EU:n ulkopuolisiin maihin, myös Yhdysvaltoihin, Euroopan komission vakiosopimuslausekkeiden mukaisesti. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla.',
    'Toinen on Google Ads, jonka tarjoaa Google Ireland Limited. Se kertoo Googlelle, millä sivulla käyt, sekä teknisiä tietoja selaimestasi ja laitteestasi, ja se asettaa evästeen _gcl_au ja, jos tulit jostakin mainoksestamme, evästeen _gcl_aw. Molempia säilytetään enintään 90 päivää. Se voi myös säilyttää mainosnapsautuksen tiedot selaimesi tallennustilassa nimellä _gcl_ls. Käytämme sitä mainostemme mittaamiseen Googlessa ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. Google ja MR software I/S vastaavat kukin tietojen omasta käytöstään, ja Google voi yhdistää käynnin Google-tiliisi Googlen oman tietosuojakäytännön mukaisesti. Google voi siirtää tiedot Yhdysvaltoihin. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla. Emme käytä Google Analyticsia näillä sivuilla.',
    'Jos valitset Vain välttämättömät, mitään tunnisteita ei ladata eikä mitään lähetetä Metalle, LinkedInille tai Googlelle. Voit muuttaa vastaustasi milloin tahansa Evästeasetukset-kohdasta jokaisen sivun alalaidassa. Jos peruutat suostumuksesi, poistamme evästeet ja tallennetut tiedot, jotka tunnisteet asettivat tälle sivustolle, ja lopetamme niiden lataamisen.',
  ],
  rights: 'Oikeutesi', rightsText: 'Voit pyytää pääsyä tietoihin, oikaisua, poistoa ja käsittelyn rajoittamista, ja voit vastustaa käsittelyä. Voit tehdä valituksen Tanskan tietosuojaviranomaiselle Datatilsynetille, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
  home: 'Etusivu', title: 'Tietosuojakäytäntö',
  saley: `<section id="saley-email">
      <h2>Saley-kampanjasähköpostit</h2>
      <p>MR software I/S on rekisterinpitäjä. Käytämme Saleyta tilauksesi hallintaan ja markkinointisähköpostien lähettämiseen niistä MR Softwaren tuotteista, joista olet suostunut kuulemaan. Perustamme käsittelyn suostumukseesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla. Jos tilaat lomakkeella, lähetämme vahvistussähköpostin ja aktivoimme tilauksesi, kun vahvistat sen.</p>
      <p>Käytämme sähköpostiosoitettasi ja, kun tiedot ovat saatavilla, nimeäsi, yritystäsi, maatasi ja kieltäsi. Tiedot tulevat tilauksestasi, suorasta yhteydenotosta kanssamme tai kirjallisesta merkinnästä suostumuksestasi. Voimme käyttää julkisia yrityslähteitä yritystietoihin. Säilytämme merkinnän siitä, mihin suostuit ja milloin, sekä lähetetyt viestit ja toimitustulokset, kuten sen, palautuiko sähköposti.</p>
      <p>Microsoft Azure säilyttää kampanjatiedot Euroopassa. Microsoft Azure Communication Services käyttää sähköpostiosoitettasi ja viestiä sen toimittamiseen ja ilmoittaa meille toimitustilan.</p>
      <p>Voit peruuttaa suostumuksesi milloin tahansa kunkin kampanjasähköpostin peruutuslinkistä. Voit myös vastustaa tietojesi käyttöä suoramarkkinointiin tai pyytää pääsyä, oikaisua, poistoa tai rajoittamista kirjoittamalla osoitteeseen <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. Voit tehdä valituksen Datatilsynetille, Tanskan tietosuojaviranomaiselle.</p>
      <p>Säilytämme kampanjatietoja niin kauan kuin tarvitaan tilauksesi hallintaan, toimitusongelmien käsittelyyn tai suostumuksen dokumentointiin. Peruutuksen jälkeen voimme säilyttää sähköpostiosoitteesi ja peruutuspäivän niin kauan kuin tarvitaan lisämarkkinoinnin estämiseksi. Oikeutettu etumme kunnioittaa valintaasi on tämän merkinnän säilyttämisen peruste asetuksen 6 artiklan 1 kohdan f alakohdan nojalla.</p>
    </section>`,
};

privacyCopy.nl = {
  lead: 'Dit beleid geldt voor de openbare pagina’s op mrsoftware.dk en voor campagne-e-mails die MR software I/S via Saley verstuurt. Het deel over de openbare site geldt vanaf 26 december 2026.',
  short: 'In het kort', points: [
    'We gebruiken advertentietags van Meta, LinkedIn en Google om onze advertenties te meten en te tonen, maar alleen als je dat toestaat. Tot die tijd plaatsen de openbare pagina’s geen cookies en sturen ze niets naar Meta, LinkedIn of Google.',
    'We verkopen je gegevens niet. De startpagina laadt ook een klein script voor AI-assistenten, en dat stuurt niets.',
    'Als je ons mailt, gebruiken we wat je stuurt om je te antwoorden.',
    'We sturen Saley-campagne-e-mails met jouw toestemming. Je kunt je afmelden via de link in elke campagne-e-mail.',
    `Je kunt vragen om in te zien, te corrigeren of te wissen wat we bewaren. Schrijf naar ${contact}.`,
  ],
  site: 'De openbare website', siteText: [
    `${company}, Denemarken, btw DK46743091, is de verwerkingsverantwoordelijke voor de openbare pagina’s. Schrijf naar ${mail}.`,
    'Elke pagina laadt een klein script dat vraagt of je onze advertentietags toestaat en je antwoord in je browser onthoudt. Het antwoord wordt niet naar ons of naar iemand anders gestuurd. De startpagina laadt ook een klein script. Dat laat een AI-assistent in je eigen browser, als je er een gebruikt, de producten en contactgegevens lezen die de pagina toont. Het slaat niets op en stuurt niets naar ons of naar iemand anders. Geen enkele pagina laadt een ander script, tenzij je de advertentietags toestaat. AI-agenten kunnen dezelfde producten en contactgegevens ook lezen via twee machineadressen op de site, /mcp en /a2a. Ze antwoorden vanuit de paginatekst en bewaren niets wat een agent stuurt. Als je cookies op een eerdere versie van de site hebt toegestaan, kunnen die nog in je browser staan, en je kunt ze daar wissen. Microsoft Azure host de site in Zweden en kan een technisch verbindingslogboek bijhouden, zoals het gevraagde adres en het tijdstip. We gebruiken dat logboek niet om een terugkerende bezoeker te herkennen, en we verkopen het niet.',
    'Als je ons mailt, gebruiken we de naam, het e-mailadres, het bedrijf, het product en het bericht om je te antwoorden. De rechtsgrond is artikel 6, lid 1, onder b, van de Algemene Verordening Gegevensbescherming wanneer het bericht deel uitmaakt van het beantwoorden van je vraag, en artikel 6, lid 1, onder f, wanneer we het lang genoeg bewaren om op te volgen. We bewaren het zolang de vraag openstaat en wissen het wanneer we het niet meer nodig hebben voor dat doel. Je kunt om wissing vragen op het adres hierboven.',
  ],
  cookies: 'Cookies en advertentietags', cookiesText: [
    'Als je Toestaan kiest, laadt elke pagina de Meta Pixel van Meta Platforms Ireland Ltd. Die vertelt Meta welke pagina je bezoekt, over welk product de pagina gaat en wanneer je op een knop klikt om ons te mailen, samen met technische gegevens over je browser en apparaat. Hij stuurt je e-mail niet en ook niet wat je daarin schrijft. Hij plaatst de cookie _fbp en, als je van een van onze advertenties kwam, _fbc. Beide worden tot 90 dagen bewaard. We gebruiken de pixel om onze advertenties op Facebook en Instagram te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. Meta kan het bezoek koppelen aan wat Meta al over je weet, bijvoorbeeld als je bent ingelogd op Facebook of Instagram, volgens het eigen privacybeleid van Meta.',
    'MR software I/S en Meta zijn gezamenlijk verwerkingsverantwoordelijken voor het verzamelen van het bezoek en de klik op onze pagina’s en het doorgeven daarvan aan Meta. Meta alleen is verantwoordelijk voor wat Meta daarna met de gegevens doet. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming. Meta kan de gegevens doorgeven aan de Verenigde Staten onder het EU-U.S. Data Privacy Framework.',
    'Als je Toestaan kiest, laadt elke pagina ook Google Tag Manager van Google Ireland Limited, die de twee tags hieronder start. Google ontvangt je IP-adres en technische gegevens over je browser wanneer die wordt geladen.',
    'De eerste is de LinkedIn Insight Tag van LinkedIn Ireland Unlimited Company. Die vertelt LinkedIn welke pagina je bezoekt en van welke pagina je kwam, samen met je IP-adres, het tijdstip en technische gegevens over je browser en apparaat. Hij kan ook een identificatie, li_adsId, bewaren in de opslag van je browser of in een cookie die tot 180 dagen wordt bewaard. Als je van een van onze LinkedIn-advertenties kwam, kan hij ook de cookies li_fat_id, bewaard tot 30 dagen, en li_giant, bewaard tot 7 dagen, plaatsen. LinkedIn plaatst ook eigen cookies op linkedin.com. We hebben het deel van de tag uitgeschakeld dat klikken en tijd op de pagina rapporteert.',
    'We gebruiken de tag om onze advertenties op LinkedIn te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. LinkedIn kan het bezoek koppelen aan je LinkedIn-profiel. Wij zien alleen cijfers voor groepen, niet wie je bent. LinkedIn is verantwoordelijk voor het eigen gebruik van de gegevens volgens het eigen privacybeleid, en kan ze doorgeven aan landen buiten de EU, waaronder de Verenigde Staten, onder de standaardcontractbepalingen van de Europese Commissie. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming.',
    'De tweede is Google Ads van Google Ireland Limited. Die vertelt Google welke pagina je bezoekt, samen met technische gegevens over je browser en apparaat, en plaatst de cookie _gcl_au en, als je van een van onze advertenties kwam, _gcl_aw. Beide worden tot 90 dagen bewaard. Hij kan ook gegevens van de advertentieklik bewaren in de opslag van je browser, onder de naam _gcl_ls. We gebruiken hem om onze advertenties op Google te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. Google en MR software I/S zijn elk verantwoordelijk voor hun eigen gebruik van de gegevens, en Google kan het bezoek koppelen aan je Google-account volgens het eigen privacybeleid van Google. Google kan de gegevens doorgeven aan de Verenigde Staten. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming. We gebruiken Google Analytics niet op deze pagina’s.',
    'Als je Alleen noodzakelijke kiest, wordt geen van de tags geladen en wordt niets naar Meta, LinkedIn of Google gestuurd. Je kunt je antwoord altijd wijzigen via Cookie-instellingen onderaan elke pagina. Als je je toestemming intrekt, verwijderen we de cookies en de opgeslagen gegevens die de tags op deze site hebben geplaatst en stoppen we met het laden ervan.',
  ],
  rights: 'Je rechten', rightsText: 'Je kunt inzage, rectificatie, wissing en beperking vragen, en je kunt bezwaar maken. Je kunt een klacht indienen bij de Deense gegevensbeschermingsautoriteit Datatilsynet, Carl Jacobsens Vej 35, 2500 Valby, <a href="mailto:dt@datatilsynet.dk">dt@datatilsynet.dk</a>.',
  home: 'Home', title: 'Privacybeleid',
  saley: `<section id="saley-email">
      <h2>Campagne-e-mails via Saley</h2>
      <p>MR software I/S is de verwerkingsverantwoordelijke. We gebruiken Saley om je aanmelding te beheren en marketing-e-mails te sturen over de producten van MR Software waarover je hebt ingestemd om te horen. We baseren ons op jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming. Als je je via een formulier aanmeldt, sturen we een bevestigingsmail en activeren we je aanmelding wanneer je die bevestigt.</p>
      <p>We gebruiken je e-mailadres en, wanneer beschikbaar, je naam, bedrijf, land en taal. Deze gegevens komen uit je aanmelding, rechtstreeks contact met ons of een schriftelijke vastlegging van je toestemming. We kunnen openbare bedrijfsbronnen gebruiken voor bedrijfsgegevens. We bewaren wat je hebt aanvaard en wanneer, welke berichten zijn verzonden en bezorgresultaten, zoals of een e-mail is teruggestuurd.</p>
      <p>Microsoft Azure host de campagnegegevens in Europa. Microsoft Azure Communication Services gebruikt je e-mailadres en het bericht om het te bezorgen en meldt ons de bezorgstatus.</p>
      <p>Je kunt je toestemming altijd intrekken via de afmeldlink in elke campagne-e-mail. Je kunt ook bezwaar maken tegen het gebruik van je gegevens voor direct marketing of inzage, correctie, wissing of beperking vragen door te schrijven naar <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>. Je kunt een klacht indienen bij Datatilsynet, de Deense gegevensbeschermingsautoriteit.</p>
      <p>We bewaren campagnegegevens zolang dat nodig is om je abonnement te beheren, bezorgproblemen af te handelen of toestemming te documenteren. Na een afmelding kunnen we je e-mailadres en de datum van de afmelding bewaren zolang dat nodig is om verdere marketing te voorkomen. Ons gerechtvaardigd belang om je keuze te respecteren is de grondslag om die vastlegging te bewaren op grond van artikel 6, lid 1, onder f, van de verordening.</p>
    </section>`,
};

export { localeNames };
