import { localeNames } from './azure-locales.mjs';

const company = 'MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C';
const contact = 'wp@mrsoftware.dk';
const mail = `<a href="mailto:${contact}">${contact}</a>`;

export const copy = {
  en: {
    language: 'Language', privacy: 'Privacy', security: 'Security &amp; data privacy', skip: 'Skip to content',
    missing: 'Page not found', missingText: 'The link is old, or the address is mistyped.', home: 'Go to the front page',
    consent: 'Cookies', consentTitle: 'Help us improve the site and our ads', consentText: 'May we use cookies from Meta, LinkedIn and Google? They let us see how the site is used and which of our ads work, and show the ads to you there. The three companies learn which pages you visit and when you contact us. You can change your answer at any time.',
    consentMore: 'Read about cookies', allow: 'Accept', necessary: 'Only necessary', choose: 'Choose yourself', selected: 'Accept selected', statistics: 'Statistics', statisticsText: 'Google Analytics shows us how the site is used.', ads: 'Ads', adsText: 'Meta, LinkedIn and Google Ads measure our ads and show them to you there.', settings: 'Cookie settings',
    pauseMotion: 'Pause motion', orEmail: 'or write to', whatsapp: 'Write on WhatsApp', nav: 'Main navigation', allProducts: 'All products', products: 'Products', legal: 'Legal',
  },
  da: {
    language: 'Sprog', privacy: 'Privatliv', security: 'Sikkerhed og dataprivatliv', skip: 'Hop til indhold',
    missing: 'Siden findes ikke', missingText: 'Linket er gammelt, eller adressen er skrevet forkert.', home: 'Gå til forsiden',
    consent: 'Cookies', consentTitle: 'Hjælp os med at forbedre siden og vores annoncer', consentText: 'Må vi bruge cookies fra Meta, LinkedIn og Google? Så kan vi se, hvordan siden bliver brugt, og hvilke af vores annoncer der virker, og vise annoncerne til dig dér. De tre virksomheder får at vide, hvilke sider du besøger, og når du kontakter os. Du kan altid ændre dit svar.',
    consentMore: 'Læs om cookies', allow: 'Accepter', necessary: 'Kun nødvendige', choose: 'Vælg selv', selected: 'Accepter valgte', statistics: 'Statistik', statisticsText: 'Google Analytics viser os, hvordan siden bliver brugt.', ads: 'Annoncer', adsText: 'Meta, LinkedIn og Google Ads måler vores annoncer og viser dem til dig dér.', settings: 'Cookie-indstillinger',
    pauseMotion: 'Sæt bevægelse på pause', orEmail: 'eller skriv til', whatsapp: 'Skriv på WhatsApp', nav: 'Hovednavigation', allProducts: 'Alle produkter', products: 'Produkter', legal: 'Juridisk',
  },
  sv: {
    language: 'Språk', privacy: 'Integritet', security: 'Säkerhet och dataskydd', skip: 'Hoppa till innehållet',
    missing: 'Sidan finns inte', missingText: 'Länken är gammal, eller så är adressen felstavad.', home: 'Gå till startsidan',
    consent: 'Cookies', consentTitle: 'Hjälp oss att förbättra webbplatsen och våra annonser', consentText: 'Får vi använda cookies från Meta, LinkedIn och Google? Då kan vi se hur webbplatsen används och vilka av våra annonser som fungerar, och visa annonserna för dig där. De tre företagen får veta vilka sidor du besöker och när du kontaktar oss. Du kan alltid ändra ditt svar.',
    consentMore: 'Läs om cookies', allow: 'Acceptera', necessary: 'Endast nödvändiga', choose: 'Välj själv', selected: 'Acceptera valda', statistics: 'Statistik', statisticsText: 'Google Analytics visar oss hur webbplatsen används.', ads: 'Annonser', adsText: 'Meta, LinkedIn och Google Ads mäter våra annonser och visar dem för dig där.', settings: 'Cookieinställningar',
    pauseMotion: 'Pausa rörelse', orEmail: 'eller skriv till', whatsapp: 'Skriv på WhatsApp', nav: 'Huvudnavigering', allProducts: 'Alla produkter', products: 'Produkter', legal: 'Juridik',
  },
  nb: {
    language: 'Språk', privacy: 'Personvern', security: 'Sikkerhet og personvern', skip: 'Hopp til innholdet',
    missing: 'Siden finnes ikke', missingText: 'Lenken er gammel, eller adressen er skrevet feil.', home: 'Gå til forsiden',
    consent: 'Cookies', consentTitle: 'Hjelp oss med å forbedre nettstedet og annonsene våre', consentText: 'Kan vi bruke informasjonskapsler fra Meta, LinkedIn og Google? Da kan vi se hvordan nettstedet brukes, og hvilke av annonsene våre som virker, og vise annonsene til deg der. De tre selskapene får vite hvilke sider du besøker, og når du kontakter oss. Du kan alltid endre svaret ditt.',
    consentMore: 'Les om informasjonskapsler', allow: 'Godta', necessary: 'Bare nødvendige', choose: 'Velg selv', selected: 'Godta valgte', statistics: 'Statistikk', statisticsText: 'Google Analytics viser oss hvordan nettstedet brukes.', ads: 'Annonser', adsText: 'Meta, LinkedIn og Google Ads måler annonsene våre og viser dem til deg der.', settings: 'Innstillinger for informasjonskapsler',
    pauseMotion: 'Sett bevegelse på pause', orEmail: 'eller skriv til', whatsapp: 'Skriv på WhatsApp', nav: 'Hovednavigasjon', allProducts: 'Alle produkter', products: 'Produkter', legal: 'Juridisk',
  },
  de: {
    language: 'Sprache', privacy: 'Datenschutz', security: 'Sicherheit und Datenschutz', skip: 'Zum Inhalt springen',
    missing: 'Seite nicht gefunden', missingText: 'Der Link ist alt, oder die Adresse ist falsch geschrieben.', home: 'Zur Startseite',
    consent: 'Cookies', consentTitle: 'Helfen Sie uns, die Website und unsere Anzeigen zu verbessern', consentText: 'Dürfen wir Cookies von Meta, LinkedIn und Google verwenden? So sehen wir, wie die Website genutzt wird und welche unserer Anzeigen wirken, und können Ihnen die Anzeigen dort zeigen. Die drei Unternehmen erfahren, welche Seiten Sie besuchen und wann Sie uns kontaktieren. Sie können Ihre Antwort jederzeit ändern.',
    consentMore: 'Mehr über Cookies', allow: 'Akzeptieren', necessary: 'Nur notwendige', choose: 'Selbst auswählen', selected: 'Auswahl akzeptieren', statistics: 'Statistik', statisticsText: 'Google Analytics zeigt uns, wie die Website genutzt wird.', ads: 'Anzeigen', adsText: 'Meta, LinkedIn und Google Ads messen unsere Anzeigen und zeigen sie Ihnen dort.', settings: 'Cookie-Einstellungen',
    pauseMotion: 'Bewegung pausieren', orEmail: 'oder schreiben Sie an', whatsapp: 'Auf WhatsApp schreiben', nav: 'Hauptnavigation', allProducts: 'Alle Produkte', products: 'Produkte', legal: 'Rechtliches',
  },
  fi: {
    language: 'Kieli', privacy: 'Tietosuoja', security: 'Tietoturva ja tietosuoja', skip: 'Siirry sisältöön',
    missing: 'Sivua ei löydy', missingText: 'Linkki on vanha tai osoite on kirjoitettu väärin.', home: 'Siirry etusivulle',
    consent: 'Evästeet', consentTitle: 'Auta meitä parantamaan sivustoa ja mainoksiamme', consentText: 'Saammeko käyttää Metan, LinkedInin ja Googlen evästeitä? Niiden avulla näemme, miten sivustoa käytetään ja mitkä mainoksistamme toimivat, ja voimme näyttää mainoksia sinulle siellä. Nämä kolme yritystä saavat tietää, millä sivuilla käyt ja milloin otat meihin yhteyttä. Voit muuttaa vastaustasi milloin tahansa.',
    consentMore: 'Lue evästeistä', allow: 'Hyväksy', necessary: 'Vain välttämättömät', choose: 'Valitse itse', selected: 'Hyväksy valitut', statistics: 'Tilastot', statisticsText: 'Google Analytics näyttää meille, miten sivustoa käytetään.', ads: 'Mainokset', adsText: 'Meta, LinkedIn ja Google Ads mittaavat mainoksiamme ja näyttävät niitä sinulle siellä.', settings: 'Evästeasetukset',
    pauseMotion: 'Keskeytä liike', orEmail: 'tai kirjoita osoitteeseen', whatsapp: 'Kirjoita WhatsAppissa', nav: 'Päänavigointi', allProducts: 'Kaikki tuotteet', products: 'Tuotteet', legal: 'Oikeudelliset',
  },
  nl: {
    language: 'Taal', privacy: 'Privacybeleid', security: 'Beveiliging en privacy', skip: 'Ga naar de inhoud',
    missing: 'Pagina niet gevonden', missingText: 'De link is oud, of het adres is verkeerd getypt.', home: 'Ga naar de startpagina',
    consent: 'Cookies', consentTitle: 'Help ons de site en onze advertenties te verbeteren', consentText: 'Mogen we cookies van Meta, LinkedIn en Google gebruiken? Dan zien we hoe de site wordt gebruikt en welke van onze advertenties werken, en kunnen we de advertenties daar aan je tonen. De drie bedrijven krijgen te horen welke pagina’s je bezoekt en wanneer je contact met ons opneemt. Je kunt je antwoord altijd wijzigen.',
    consentMore: 'Meer over cookies', allow: 'Accepteren', necessary: 'Alleen noodzakelijke', choose: 'Zelf kiezen', selected: 'Selectie accepteren', statistics: 'Statistieken', statisticsText: 'Google Analytics laat ons zien hoe de site wordt gebruikt.', ads: 'Advertenties', adsText: 'Meta, LinkedIn en Google Ads meten onze advertenties en tonen ze daar aan je.', settings: 'Cookie-instellingen',
    pauseMotion: 'Beweging pauzeren', orEmail: 'of schrijf naar', whatsapp: 'Schrijf via WhatsApp', nav: 'Hoofdnavigatie', allProducts: 'Alle producten', products: 'Producten', legal: 'Juridisch',
  },
};

export const descriptions = {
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
  sv: {
    home: 'Programvara för inköp, lager, logistik och leverans. Börja med en produkt från MR Software i Aarhus. Ni behöver inte hela paketet.',
    'privacy-policy': 'Så hanterar MR Software personuppgifter på mrsoftware.dk och i kampanjmejl: samtycke till annonstaggar, förfrågningar och dina rättigheter.',
    'sikkerhed-og-dataprivatliv': 'Så skyddar MR Software dina data: åtkomst är stängd som standard, en person godkänner viktiga åtgärder och varje kunds data hålls åtskilda.',
  },
  nb: {
    home: 'Programvare for innkjøp, lager, logistikk og levering. Start med ett produkt fra MR Software i Aarhus. Dere trenger ikke hele pakken.',
    'privacy-policy': 'Slik behandler MR Software personopplysninger på mrsoftware.dk og i kampanje-e-poster: samtykke til annonsetagger, henvendelser og dine rettigheter.',
    'sikkerhed-og-dataprivatliv': 'Slik beskytter MR Software dataene dine: tilgang er stengt som standard, en person godkjenner viktige handlinger, og hver kundes data holdes atskilt.',
  },
  de: {
    home: 'Software für Einkauf, Lager, Logistik und Lieferung. Starten Sie mit einem Produkt von MR Software in Aarhus. Sie brauchen nicht das ganze Paket.',
    'privacy-policy': 'Wie MR Software personenbezogene Daten auf mrsoftware.dk und in Kampagnen-E-Mails verarbeitet: Einwilligung zu Anzeigen-Tags, Anfragen und Ihre Rechte.',
    'sikkerhed-og-dataprivatliv': 'Wie MR Software Ihre Daten schützt: Zugang ist standardmäßig geschlossen, eine Person genehmigt wichtige Aktionen, Kundendaten bleiben getrennt.',
  },
  fi: {
    home: 'Ohjelmisto ostoihin, varastoon, logistiikkaan ja toimitukseen. Aloita yhdellä MR Softwaren tuotteella Aarhusissa. Et tarvitse koko pakettia.',
    'privacy-policy': 'Miten MR Software käsittelee henkilötietoja sivustolla mrsoftware.dk ja kampanjasähköposteissa: suostumus tunnisteisiin, yhteydenotot ja oikeutesi.',
    'sikkerhed-og-dataprivatliv': 'Miten MR Software suojaa tietojasi: pääsy on oletuksena suljettu, henkilö hyväksyy tärkeät toimet, ja kunkin asiakkaan tiedot pidetään erillään.',
  },
  nl: {
    home: 'Software voor inkoop, voorraad, logistiek en levering. Begin met één product van MR Software in Aarhus. Je hebt niet het hele pakket nodig.',
    'privacy-policy': 'Hoe MR Software persoonsgegevens op mrsoftware.dk en in campagne-e-mails verwerkt: toestemming voor advertentietags, vragen en je rechten.',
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
export const readyAlt = {
  en: 'A packer tightens a red strap around packed cartons',
  da: 'En medarbejder spænder en rød strop om pakkede kasser',
  sv: 'En medarbetare spänner ett rött band runt packade kartonger',
  nb: 'En medarbeider strammer en rød stropp rundt pakkede esker',
  de: 'Eine Person spannt einen roten Gurt um gepackte Kartons',
  fi: 'Työntekijä kiristää punaisen hihnan pakattujen laatikoiden ympärille',
  nl: 'Een medewerker spant een rode band om ingepakte dozen',
};
export const transitAlt = {
  en: 'A container is lifted onto a lorry at a freight terminal',
  da: 'En container bliver løftet på en lastbil på en fragtterminal',
  sv: 'En container lyfts på en lastbil på en fraktterminal',
  nb: 'En container løftes på en lastebil på en fraktterminal',
  de: 'Ein Container wird an einem Frachtterminal auf einen Lkw gehoben',
  fi: 'Konttia nostetaan kuorma-autoon rahtiterminaalissa',
  nl: 'Een container wordt op een vrachtterminal op een vrachtwagen getild',
};
export const receivedAlt = {
  en: 'A sealed carton is handed to the person receiving it',
  da: 'En lukket papkasse bliver overdraget til modtageren',
  sv: 'En förseglad kartong lämnas över till mottagaren',
  nb: 'En lukket pappeske blir overlevert til mottakeren',
  de: 'Ein verschlossener Karton wird dem Empfänger übergeben',
  fi: 'Suljettu pahvilaatikko luovutetaan vastaanottajalle',
  nl: 'Een gesloten doos wordt aan de ontvanger overhandigd',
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

// Every page loads js/consent.js, which loads Google Analytics and the ad tags only after Accept, and js/motion.js, which moves parts of the
// page and stores and sends nothing. The front pages also load js/agent-tools.js,
// the order example is local to the page, and the contact pages load js/contact.js, which sends the form to Saley. Review this text, in every language, when a page
// loads another script or one of these does anything else.
export const privacyCopy = {
  en: {
    lead: 'This policy covers the public pages on mrsoftware.dk and campaign emails sent by MR software I/S through Saley. The public-site section applies from 31 December 2026.',
    short: 'In short', points: [
      'We use Google Analytics to see how the site is used, and ad tags from Meta, LinkedIn and Google to measure and show our ads, but only if you allow it. Until you do, the public pages set no cookies and send nothing to Meta, LinkedIn or Google.',
      'We do not sell your information. The front page also loads one small script for AI assistants, and it sends nothing.',
      'If you email us or send the form, we use what you write to answer you.',
      'We send Saley campaign emails with your consent. You can unsubscribe using the link in each campaign email.',
      `You can ask to see, correct or delete what we hold. Write to ${contact}.`,
    ],
    site: 'The public website', siteText: [
      `${company}, Denmark, VAT DK46743091, is the controller for the public pages. Write to ${mail}.`,
      '<span id="parcel">The separate parcel tracking page is an exception to the script and ad tag descriptions below. When available, it only loads our lookup and map code. When you confirm and submit, we send the tracking number, selected carrier and optional postcode to 17TRACK to retrieve scans. Our site does not save the lookup or send it to ad tags. MR software I/S asks for your consent for each lookup. You can uncheck the box before submitting.</span>',
      'On the rest of the site, each page loads one small script that asks whether you allow Google Analytics and our ad tags and remembers your answer in your browser. The answer is not sent to us or to anyone else. Each of those pages also loads one small script that moves parts of the page gently as you scroll. It stores nothing and sends nothing. The front page also loads one small script. It lets an AI assistant in your own browser, if you use one, read the products and contact details that the page shows. It stores nothing and sends nothing to us or to anyone else. The contact page also loads one small script, which sends the form. Those pages load no other script unless you allow them. AI agents can also read the same products and contact details from two machine addresses on the site, /mcp and /a2a. They answer from the page text and keep nothing that an agent sends. If you allowed cookies on an earlier version of the site, they can still be in your browser, and you can delete them there. Microsoft Azure hosts the site in Sweden and may keep a technical connection log, such as the address requested and the time. We do not use that log to recognise a returning visitor, and we do not sell it.',
      'The homepage includes an interactive sample order. Changes to the example stay in the page and disappear when you reload it.',
      'If you email us or send the form, we use the name, email address, company, product and message to answer you. The legal basis is Article 6(1)(b) of the General Data Protection Regulation when the message is part of answering your enquiry, and Article 6(1)(f) when we keep it long enough to follow up. We keep it while the enquiry is open and delete it when we no longer need it for that purpose. You can ask for deletion at the address above.',
    ],
    form: 'The contact form', formText: [
      'When you press Send, your browser sends what you wrote straight to Saley, our own sales system at saley.mrsoftware.dk. We save it there as an enquiry, so that we can answer you and follow up. Microsoft Azure hosts Saley in Sweden. When you start on the form, the page tells Saley to get ready. That request carries nothing you wrote. The page keeps nothing in your browser.',
      'To stop one network from sending a flood of messages, Saley counts the messages from the network you use. It keeps only a code made from the first part of your IP address, and replaces the count when a message arrives in a later hour.',
    ],
    whatsappPoint: 'If you write to us on WhatsApp, we use your number, profile name and messages to answer you.',
    whatsappText: 'If you write to us on WhatsApp, we receive your phone number, your WhatsApp profile name and your messages in the WhatsApp Business app, and we use them to answer you. The legal basis is the same as for email. We keep the conversation while the enquiry is open and delete it from our app when we no longer need it for that purpose. WhatsApp Ireland Limited, which is part of Meta, provides the service. It handles your information under its own privacy policy and may transfer it to countries outside the EU, including the United States. The WhatsApp buttons on our pages are only links, and WhatsApp receives nothing from our pages until you click one. On a product page the button also suggests a first message that names the product, and you can change it before you send it. You can always email us instead.',
    cookies: 'Cookies and ad tags', cookiesText: [
      'If you accept ads, each of those pages loads the Meta Pixel from Meta Platforms Ireland Ltd. It tells Meta which page you visit, which product the page is about, when you click to email us, and when you send the contact form and which product you chose in it, along with technical details about your browser and device. It does not send your email or anything else you write to us. It sets the cookie _fbp and, if you came from one of our ads, _fbc. Both are kept for up to 90 days. It also keeps a note in your browser\'s storage of the site you came from and when, under the names lastExternalReferrer and lastExternalReferrerTime. We use the pixel to measure our ads on Facebook and Instagram and to show them to people who have visited our pages. Meta can link the visit to what it already knows about you, for example if you are logged in to Facebook or Instagram, under its own privacy policy.',
      'MR software I/S and Meta are joint controllers for collecting the visit, the click and the fact that you sent the form, and passing them to Meta. Meta alone is responsible for what it does with the data afterwards. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation. Meta may transfer the data to the United States under the EU-U.S. Data Privacy Framework.',
      'If you accept statistics or ads, each of those pages also loads Google Tag Manager from Google Ireland Limited. It starts the tags you accepted: the first two below are for ads, the third for statistics. Google receives your IP address and technical details about your browser when it is loaded.',
      'The first is the LinkedIn Insight Tag from LinkedIn Ireland Unlimited Company. It tells LinkedIn which page you visit, which page you came from and when you send the contact form, along with your IP address, the time and technical details about your browser and device. It does not send your email or anything else you write to us. It can also keep an identifier, li_adsId, in your browser\'s storage or in a cookie kept for up to 180 days. If you came from one of our LinkedIn ads, it can also set the cookies li_fat_id, kept for up to 30 days, and li_giant, kept for up to 7 days. LinkedIn also sets its own cookies on linkedin.com. We have switched off the part of the tag that reports clicks and time on the page.',
      'We use the tag to measure our ads on LinkedIn and to show them to people who have visited our pages. LinkedIn can link the visit to your LinkedIn profile. We only see figures for groups, not who you are. LinkedIn is responsible for its own use of the data under its own privacy policy, and it may transfer the data to countries outside the EU, including the United States, under the European Commission\'s standard contractual clauses. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
      'The second is Google Ads from Google Ireland Limited. It tells Google which page you visit, and when you start on the contact form and send it, along with technical details about your browser and device. It does not send your email or anything else you write to us. It sets the cookie _gcl_au and, if you came from one of our ads, _gcl_aw. Both are kept for up to 90 days. It can also keep details of the ad click in your browser\'s storage, under the name _gcl_ls. We use it to measure our ads on Google and to show them to people who have visited our pages. Google and MR software I/S are each responsible for their own use of the data, and Google can link the visit to your Google account under its own privacy policy. Google may transfer the data to the United States under the EU-U.S. Data Privacy Framework. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
      'The third is Google Analytics from Google Ireland Limited. It tells Google which pages you visit and how you came to the site, along with technical details about your browser and device and roughly where you are. It can also report what you do on a page, such as scrolling, clicking a link that leaves the site, and starting on the contact form and sending it. It does not send your email or anything else you write to us. It sets the cookie _ga and one whose name begins with _ga_. Both are kept for up to two years. We use it to see how many people visit the pages and which pages they read, so we can improve the site. We only see figures, not who you are. Google handles the data on our behalf and may transfer it to the United States under the EU-U.S. Data Privacy Framework. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
      'If you choose Only necessary, none of the tags load and nothing is sent to Meta, LinkedIn or Google. With Choose yourself you can accept statistics and ads separately. You can change your answer at any time with Cookie settings at the bottom of the home page. If you withdraw your consent, we remove the cookies and the stored details the tags set on this site and stop loading them.',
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
    lead: 'Denne politik gælder de offentlige sider på mrsoftware.dk og de kampagnemails, som MR software I/S sender via Saley. Afsnittet om de offentlige sider gælder fra 31. december 2026.',
    short: 'Kort fortalt', points: [
      'Vi bruger Google Analytics til at se, hvordan siden bliver brugt, og annoncetags fra Meta, LinkedIn og Google til at måle og vise vores annoncer, men kun hvis du tillader det. Indtil da sætter de offentlige sider ingen cookies og sender ingenting til Meta, LinkedIn eller Google.',
      'Vi sælger ikke dine oplysninger. Forsiden indlæser også et lille script til AI-assistenter, og det sender ingenting.',
      'Hvis du skriver til os på e-mail eller i formularen, bruger vi det, du skriver, til at svare dig.',
      'Vi sender kampagnemails via Saley med dit samtykke. Du kan afmelde dig via linket i hver kampagnemail.',
      `Du kan bede om at se, rette eller slette det, vi har. Skriv til ${contact}.`,
    ],
    site: 'Det offentlige website', siteText: [
      `${company}, Danmark, momsnr. DK46743091, er dataansvarlig for de offentlige sider. Skriv til ${mail}.`,
      '<span id="parcel">Den særskilte pakkesporingsside er en undtagelse fra beskrivelserne af scripts og annoncetags nedenfor. Når siden er tilgængelig, indlæser den kun vores kode til opslag og kort. Når du bekræfter og sender, videregiver vi pakkenummer, valgt transportør og eventuelt postnummer til 17TRACK for at hente registreringer. Vores website gemmer ikke opslaget og sender det ikke til annoncetags. MR software I/S beder om dit samtykke til hvert opslag. Du kan fjerne fluebenet, før du sender.</span>',
      'På resten af websitet indlæser hver side et lille script, der spørger, om du tillader Google Analytics og vores annoncetags, og husker dit svar i din browser. Svaret sendes ikke til os eller andre. De sider indlæser også et lille script, der lader dele af siden bevæge sig roligt, når du ruller. Det gemmer ingenting og sender ingenting. Forsiden indlæser også et lille script. Det lader en AI-assistent i din egen browser, hvis du bruger en, læse de produkter og kontaktoplysninger, som siden viser. Det gemmer ingenting og sender ingenting til os eller andre. Kontaktsiden indlæser også et lille script, som sender formularen. De sider indlæser ingen andre scripts, medmindre du tillader dem. AI-agenter kan også læse de samme produkter og kontaktoplysninger fra to maskineadresser på websitet, /mcp og /a2a. De svarer ud fra sidens tekst og gemmer intet af det, en agent sender. Hvis du tillod cookies på en tidligere udgave af websitet, kan de stadig ligge i din browser, og du kan slette dem der. Microsoft Azure hoster websitet i Sverige og kan gemme en teknisk forbindelseslog, eksempelvis med den adresse, der blev anmodet om, og tidspunktet. Vi bruger ikke loggen til at genkende tilbagevendende besøgende, og vi sælger den ikke.',
      'Forsiden har en interaktiv eksempelordre. Dine ændringer i eksemplet bliver på siden og forsvinder, når du genindlæser den.',
      'Hvis du sender os en e-mail eller formularen, bruger vi navn, e-mailadresse, virksomhed, produkt og besked til at svare dig. Retsgrundlaget er databeskyttelsesforordningens artikel 6, stk. 1, litra b, når beskeden indgår i besvarelsen af din henvendelse, og artikel 6, stk. 1, litra f, når vi opbevarer den længe nok til at følge op. Vi opbevarer den, mens henvendelsen er åben, og sletter den, når vi ikke længere har brug for den til det formål. Du kan bede om sletning på adressen ovenfor.',
    ],
    form: 'Kontaktformularen', formText: [
      'Når du trykker Send, sender din browser det, du har skrevet, direkte til Saley, vores eget salgssystem på saley.mrsoftware.dk. Vi gemmer det dér som en henvendelse, så vi kan svare dig og følge op. Microsoft Azure hoster Saley i Sverige. Når du går i gang med formularen, giver siden Saley besked om at gøre sig klar. Den besked indeholder intet af det, du har skrevet. Siden gemmer ingenting i din browser.',
      'For at ét netværk ikke kan sende en strøm af beskeder, tæller Saley beskederne fra det netværk, du bruger. Saley gemmer kun en kode dannet af den første del af din IP-adresse og erstatter tællingen, når der kommer en besked i en senere time.',
    ],
    whatsappPoint: 'Hvis du skriver til os på WhatsApp, bruger vi dit nummer, dit profilnavn og dine beskeder til at svare dig.',
    whatsappText: 'Hvis du skriver til os på WhatsApp, modtager vi dit telefonnummer, dit profilnavn på WhatsApp og dine beskeder i appen WhatsApp Business, og vi bruger dem til at svare dig. Retsgrundlaget er det samme som for e-mail. Vi opbevarer samtalen, mens henvendelsen er åben, og sletter den fra vores app, når vi ikke længere har brug for den til det formål. WhatsApp Ireland Limited, som er en del af Meta, leverer tjenesten. WhatsApp behandler dine oplysninger efter sin egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA. WhatsApp-knapperne på vores sider er kun links, og WhatsApp modtager ingenting fra vores sider, før du klikker på en af dem. På en produktside foreslår knappen også en første besked med produktets navn, og du kan ændre den, før du sender den. Du kan altid skrive en e-mail i stedet.',
    cookies: 'Cookies og annoncetags', cookiesText: [
      'Hvis du accepterer annoncer, indlæser de sider Meta Pixel fra Meta Platforms Ireland Ltd. Den fortæller Meta, hvilken side du besøger, hvilket produkt siden handler om, når du klikker for at skrive en e-mail til os, og når du sender kontaktformularen, og hvilket produkt du valgte i den, sammen med tekniske oplysninger om din browser og enhed. Den sender ikke din e-mail eller andet, du skriver til os. Den sætter cookien _fbp og, hvis du kom fra en af vores annoncer, _fbc. Begge gemmes i op til 90 dage. Den gemmer også en note i din browsers lager om, hvilket website du kom fra og hvornår, under navnene lastExternalReferrer og lastExternalReferrerTime. Vi bruger pixlen til at måle vores annoncer på Facebook og Instagram og til at vise dem til folk, der har besøgt vores sider. Meta kan koble besøget med det, Meta i forvejen ved om dig, for eksempel hvis du er logget ind på Facebook eller Instagram, efter Metas egen privatlivspolitik.',
      'MR software I/S og Meta er fælles dataansvarlige for at indsamle besøget, klikket og det, at du sendte formularen, og videregive det til Meta. Meta er alene ansvarlig for, hvad Meta gør med oplysningerne bagefter. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a. Meta kan overføre oplysningerne til USA under EU-U.S. Data Privacy Framework.',
      'Hvis du accepterer statistik eller annoncer, indlæser de sider også Google Tag Manager fra Google Ireland Limited. Det starter de tags, du har accepteret: de to første herunder hører til annoncer, det tredje til statistik. Google modtager din IP-adresse og tekniske oplysninger om din browser, når det indlæses.',
      'Det første er LinkedIn Insight Tag fra LinkedIn Ireland Unlimited Company. Det fortæller LinkedIn, hvilken side du besøger, hvilken side du kom fra, og når du sender kontaktformularen, sammen med din IP-adresse, tidspunktet og tekniske oplysninger om din browser og enhed. Det sender ikke din e-mail eller andet, du skriver til os. Det kan også gemme et id, li_adsId, i din browsers lager eller i en cookie, der gemmes i op til 180 dage. Hvis du kom fra en af vores annoncer på LinkedIn, kan det også sætte cookierne li_fat_id, der gemmes i op til 30 dage, og li_giant, der gemmes i op til 7 dage. LinkedIn sætter også sine egne cookies på linkedin.com. Vi har slået den del af tagget fra, der rapporterer klik og tid på siden.',
      'Vi bruger tagget til at måle vores annoncer på LinkedIn og til at vise dem til folk, der har besøgt vores sider. LinkedIn kan koble besøget med din LinkedIn-profil. Vi ser kun tal for grupper, ikke hvem du er. LinkedIn er selv ansvarlig for sin egen brug af oplysningerne efter LinkedIns egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA, efter EU-Kommissionens standardkontraktbestemmelser. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
      'Det andet er Google Ads fra Google Ireland Limited. Det fortæller Google, hvilken side du besøger, og når du går i gang med kontaktformularen og sender den, sammen med tekniske oplysninger om din browser og enhed. Det sender ikke din e-mail eller andet, du skriver til os. Det sætter cookien _gcl_au og, hvis du kom fra en af vores annoncer, _gcl_aw. Begge gemmes i op til 90 dage. Det kan også gemme oplysninger om klikket på annoncen i din browsers lager under navnet _gcl_ls. Vi bruger det til at måle vores annoncer på Google og til at vise dem til folk, der har besøgt vores sider. Google og MR software I/S er hver især ansvarlige for deres egen brug af oplysningerne, og Google kan koble besøget med din Google-konto efter Googles egen privatlivspolitik. Google kan overføre oplysningerne til USA under EU-U.S. Data Privacy Framework. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
      'Det tredje er Google Analytics fra Google Ireland Limited. Det fortæller Google, hvilke sider du besøger, og hvordan du kom til websitet, sammen med tekniske oplysninger om din browser og enhed og cirka hvor du befinder dig. Det kan også rapportere, hvad du gør på en side, for eksempel at du ruller, klikker på et link væk fra websitet, går i gang med kontaktformularen og sender den. Det sender ikke din e-mail eller andet, du skriver til os. Det sætter cookien _ga og en cookie, hvis navn begynder med _ga_. Begge gemmes i op til to år. Vi bruger det til at se, hvor mange der besøger siderne, og hvilke sider de læser, så vi kan gøre websitet bedre. Vi ser kun tal, ikke hvem du er. Google behandler oplysningerne på vores vegne og kan overføre dem til USA under EU-U.S. Data Privacy Framework. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
      'Hvis du vælger Kun nødvendige, indlæses ingen af dem, og der sendes ingenting til Meta, LinkedIn eller Google. Med Vælg selv kan du acceptere statistik og annoncer hver for sig. Du kan ændre dit svar når som helst med Cookie-indstillinger nederst på forsiden. Hvis du trækker dit samtykke tilbage, fjerner vi de cookies og gemte oplysninger, de har sat på dette website, og stopper med at indlæse dem.',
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
  lead: 'Den här policyn gäller de offentliga sidorna på mrsoftware.dk och de kampanjmejl som MR software I/S skickar via Saley. Avsnittet om den offentliga webbplatsen gäller från 31 december 2026.',
  short: 'Kort sagt', points: [
    'Vi använder Google Analytics för att se hur webbplatsen används, och annonstaggar från Meta, LinkedIn och Google för att mäta och visa våra annonser, men bara om du tillåter det. Tills dess sätter de offentliga sidorna inga cookies och skickar ingenting till Meta, LinkedIn eller Google.',
    'Vi säljer inte dina uppgifter. Startsidan laddar också ett litet skript för AI-assistenter, och det skickar ingenting.',
    'Om du mejlar oss eller skickar formuläret använder vi det du skriver för att svara dig.',
    'Vi skickar kampanjmejl via Saley med ditt samtycke. Du kan avsluta prenumerationen via länken i varje kampanjmejl.',
    `Du kan be att få se, rätta eller radera det vi har. Skriv till ${contact}.`,
  ],
  site: 'Den offentliga webbplatsen', siteText: [
    `${company}, Danmark, momsnr. DK46743091, är personuppgiftsansvarig för de offentliga sidorna. Skriv till ${mail}.`,
    '<span id="parcel">Den separata spårningssidan är ett undantag från beskrivningarna av skript och annonstaggar nedan. När sidan är tillgänglig laddas bara vår kod för sökning och karta. När du bekräftar och skickar vidarebefordrar vi spårningsnummer, vald transportör och eventuellt postnummer till 17TRACK för att hämta händelser. Vår webbplats sparar inte sökningen och skickar den inte till annonstaggar. MR software I/S ber om ditt samtycke för varje sökning. Du kan avmarkera rutan innan du skickar.</span>',
    'På resten av webbplatsen laddar varje sida ett litet skript som frågar om du tillåter Google Analytics och våra annonstaggar och kommer ihåg ditt svar i webbläsaren. Svaret skickas inte till oss eller till någon annan. Dessa sidor laddar också ett litet skript som låter delar av sidan röra sig lugnt när du rullar. Det sparar ingenting och skickar ingenting. Startsidan laddar också ett litet skript. Det låter en AI-assistent i din egen webbläsare, om du använder en, läsa de produkter och kontaktuppgifter som sidan visar. Det sparar ingenting och skickar ingenting till oss eller till någon annan. Kontaktsidan laddar också ett litet skript, som skickar formuläret. Dessa sidor laddar inga andra skript om du inte tillåter dem. AI-agenter kan också läsa samma produkter och kontaktuppgifter från två maskinadresser på webbplatsen, /mcp och /a2a. De svarar utifrån sidans text och sparar ingenting som en agent skickar. Om du tillät cookies på en tidigare version av webbplatsen kan de fortfarande finnas i webbläsaren, och du kan radera dem där. Microsoft Azure är värd för webbplatsen i Sverige och kan spara en teknisk anslutningslogg, till exempel den begärda adressen och tiden. Vi använder inte loggen för att känna igen en återkommande besökare, och vi säljer den inte.',
    'På startsidan finns en interaktiv exempelorder. Dina ändringar stannar på sidan och försvinner när du laddar om den.',
    'Om du mejlar oss eller skickar formuläret använder vi namn, e-postadress, företag, produkt och meddelande för att svara dig. Den rättsliga grunden är artikel 6.1 b i dataskyddsförordningen när meddelandet ingår i att besvara din förfrågan, och artikel 6.1 f när vi sparar det tillräckligt länge för att följa upp. Vi sparar det medan förfrågan är öppen och raderar det när vi inte längre behöver det för det ändamålet. Du kan be om radering på adressen ovan.',
  ],
  form: 'Kontaktformuläret', formText: [
    'När du trycker på Skicka skickar din webbläsare det du har skrivit direkt till Saley, vårt eget säljsystem på saley.mrsoftware.dk. Vi sparar det där som en förfrågan, så att vi kan svara dig och följa upp. Microsoft Azure är värd för Saley i Sverige. När du börjar med formuläret ber sidan Saley att göra sig redo. Den begäran innehåller inget av det du har skrivit. Sidan sparar ingenting i din webbläsare.',
    'För att ett enda nätverk inte ska kunna skicka en flod av meddelanden räknar Saley meddelandena från det nätverk du använder. Saley sparar bara en kod som skapas av den första delen av din IP-adress, och ersätter räkningen när ett meddelande kommer in under en senare timme.',
  ],
  whatsappPoint: 'Om du skriver till oss på WhatsApp använder vi ditt nummer, ditt profilnamn och dina meddelanden för att svara dig.',
  whatsappText: 'Om du skriver till oss på WhatsApp tar vi emot ditt telefonnummer, ditt profilnamn på WhatsApp och dina meddelanden i appen WhatsApp Business, och vi använder dem för att svara dig. Den rättsliga grunden är densamma som för e-post. Vi sparar samtalet medan förfrågan är öppen och raderar det från vår app när vi inte längre behöver det för det ändamålet. WhatsApp Ireland Limited, som är en del av Meta, tillhandahåller tjänsten. WhatsApp behandlar dina uppgifter enligt sin egen integritetspolicy och kan föra över dem till länder utanför EU, inklusive USA. WhatsApp-knapparna på våra sidor är bara länkar, och WhatsApp tar inte emot något från våra sidor förrän du klickar på en av dem. På en produktsida föreslår knappen också ett första meddelande med produktens namn, och du kan ändra det innan du skickar det. Du kan alltid mejla oss i stället.',
  cookies: 'Cookies och annonstaggar', cookiesText: [
    'Om du accepterar annonser laddar dessa sidor Meta Pixel från Meta Platforms Ireland Ltd. Den berättar för Meta vilken sida du besöker, vilken produkt sidan handlar om, när du klickar för att mejla oss, och när du skickar kontaktformuläret och vilken produkt du valde i det, tillsammans med tekniska uppgifter om din webbläsare och enhet. Den skickar inte din e-post eller något annat du skriver till oss. Den sätter cookien _fbp och, om du kom från en av våra annonser, _fbc. Båda sparas i upp till 90 dagar. Den sparar också en anteckning i webbläsarens lagring om vilken webbplats du kom från och när, under namnen lastExternalReferrer och lastExternalReferrerTime. Vi använder pixeln för att mäta våra annonser på Facebook och Instagram och för att visa dem för personer som har besökt våra sidor. Meta kan koppla besöket till det Meta redan vet om dig, till exempel om du är inloggad på Facebook eller Instagram, enligt Metas egen integritetspolicy.',
    'MR software I/S och Meta är gemensamt personuppgiftsansvariga för att samla in besöket, klicket och att du skickade formuläret, och lämna det till Meta. Meta ensam ansvarar för vad Meta gör med uppgifterna efteråt. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen. Meta kan föra över uppgifterna till USA enligt EU-U.S. Data Privacy Framework.',
    'Om du accepterar statistik eller annonser laddar dessa sidor också Google Tag Manager från Google Ireland Limited. Den startar de taggar du har accepterat: de två första nedan hör till annonser, den tredje till statistik. Google tar emot din IP-adress och tekniska uppgifter om din webbläsare när den laddas.',
    'Den första är LinkedIn Insight Tag från LinkedIn Ireland Unlimited Company. Den berättar för LinkedIn vilken sida du besöker, vilken sida du kom från och när du skickar kontaktformuläret, tillsammans med din IP-adress, tiden och tekniska uppgifter om din webbläsare och enhet. Den skickar inte din e-post eller något annat du skriver till oss. Den kan också spara en identifierare, li_adsId, i webbläsarens lagring eller i en cookie som sparas i upp till 180 dagar. Om du kom från en av våra LinkedIn-annonser kan den också sätta cookierna li_fat_id, som sparas i upp till 30 dagar, och li_giant, som sparas i upp till 7 dagar. LinkedIn sätter också egna cookies på linkedin.com. Vi har stängt av den del av taggen som rapporterar klick och tid på sidan.',
    'Vi använder taggen för att mäta våra annonser på LinkedIn och för att visa dem för personer som har besökt våra sidor. LinkedIn kan koppla besöket till din LinkedIn-profil. Vi ser bara siffror för grupper, inte vem du är. LinkedIn ansvarar för sin egen användning av uppgifterna enligt sin egen integritetspolicy och kan föra över dem till länder utanför EU, inklusive USA, enligt Europeiska kommissionens standardavtalsklausuler. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen.',
    'Den andra är Google Ads från Google Ireland Limited. Den berättar för Google vilken sida du besöker, och när du börjar fylla i kontaktformuläret och skickar det, tillsammans med tekniska uppgifter om din webbläsare och enhet. Den skickar inte din e-post eller något annat du skriver till oss. Den sätter cookien _gcl_au och, om du kom från en av våra annonser, _gcl_aw. Båda sparas i upp till 90 dagar. Den kan också spara uppgifter om annonsklicket i webbläsarens lagring under namnet _gcl_ls. Vi använder den för att mäta våra annonser på Google och för att visa dem för personer som har besökt våra sidor. Google och MR software I/S ansvarar var för sig för sin egen användning av uppgifterna, och Google kan koppla besöket till ditt Google-konto enligt Googles egen integritetspolicy. Google kan föra över uppgifterna till USA enligt EU-U.S. Data Privacy Framework. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen.',
    'Den tredje är Google Analytics från Google Ireland Limited. Den berättar för Google vilka sidor du besöker och hur du kom till webbplatsen, tillsammans med tekniska uppgifter om din webbläsare och enhet och ungefär var du befinner dig. Den kan också rapportera vad du gör på en sida, till exempel att du rullar, klickar på en länk som leder bort från webbplatsen, börjar fylla i kontaktformuläret och skickar det. Den skickar inte din e-post eller något annat du skriver till oss. Den sätter cookien _ga och en cookie vars namn börjar med _ga_. Båda sparas i upp till två år. Vi använder den för att se hur många som besöker sidorna och vilka sidor de läser, så att vi kan göra webbplatsen bättre. Vi ser bara siffror, inte vem du är. Google behandlar uppgifterna för vår räkning och kan föra över dem till USA enligt EU-U.S. Data Privacy Framework. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen.',
    'Om du väljer Endast nödvändiga laddas inga av taggarna och ingenting skickas till Meta, LinkedIn eller Google. Med Välj själv kan du acceptera statistik och annonser var för sig. Du kan ändra ditt svar när som helst med Cookieinställningar längst ned på startsidan. Om du återkallar ditt samtycke tar vi bort de cookies och sparade uppgifter som taggarna har satt på den här webbplatsen och slutar ladda dem.',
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
  lead: 'Denne policyen gjelder de offentlige sidene på mrsoftware.dk og kampanje-e-postene som MR software I/S sender via Saley. Avsnittet om det offentlige nettstedet gjelder fra 31. desember 2026.',
  short: 'Kort fortalt', points: [
    'Vi bruker Google Analytics for å se hvordan nettstedet brukes, og annonsetagger fra Meta, LinkedIn og Google for å måle og vise annonsene våre, men bare hvis du tillater det. Inntil da setter de offentlige sidene ingen informasjonskapsler og sender ingenting til Meta, LinkedIn eller Google.',
    'Vi selger ikke opplysningene dine. Forsiden laster også et lite skript for AI-assistenter, og det sender ingenting.',
    'Hvis du sender oss e-post eller skjemaet, bruker vi det du skriver, til å svare deg.',
    'Vi sender kampanje-e-poster via Saley med ditt samtykke. Du kan melde deg av via lenken i hver kampanje-e-post.',
    `Du kan be om å se, rette eller slette det vi har. Skriv til ${contact}.`,
  ],
  site: 'Det offentlige nettstedet', siteText: [
    `${company}, Danmark, mva. DK46743091, er behandlingsansvarlig for de offentlige sidene. Skriv til ${mail}.`,
    '<span id="parcel">Den separate sporingssiden er et unntak fra beskrivelsen av skript og annonsetagger nedenfor. Når siden er tilgjengelig, laster den bare vår kode for oppslag og kart. Når du bekrefter og sender, videresender vi sporingsnummer, valgt transportør og eventuelt postnummer til 17TRACK for å hente hendelser. Nettstedet lagrer ikke oppslaget og sender det ikke til annonsetagger. MR software I/S ber om ditt samtykke for hvert oppslag. Du kan fjerne krysset før du sender.</span>',
    'På resten av nettstedet laster hver side et lite skript som spør om du tillater Google Analytics og annonsetaggene våre og husker svaret ditt i nettleseren. Svaret sendes ikke til oss eller til noen andre. Disse sidene laster også et lite skript som lar deler av siden bevege seg rolig når du ruller. Det lagrer ingenting og sender ingenting. Forsiden laster også et lite skript. Det lar en AI-assistent i din egen nettleser, hvis du bruker en, lese produktene og kontaktopplysningene som siden viser. Det lagrer ingenting og sender ingenting til oss eller til noen andre. Kontaktsiden laster også et lite skript, som sender skjemaet. Disse sidene laster ingen andre skript med mindre du tillater dem. AI-agenter kan også lese de samme produktene og kontaktopplysningene fra to maskinadresser på nettstedet, /mcp og /a2a. De svarer ut fra sidens tekst og lagrer ingenting som en agent sender. Hvis du tillot informasjonskapsler på en tidligere versjon av nettstedet, kan de fortsatt ligge i nettleseren, og du kan slette dem der. Microsoft Azure er vert for nettstedet i Sverige og kan lagre en teknisk tilkoblingslogg, for eksempel adressen som ble forespurt og tidspunktet. Vi bruker ikke loggen til å gjenkjenne en tilbakevendende besøkende, og vi selger den ikke.',
    'Forsiden har en interaktiv eksempelordre. Endringene dine blir på siden og forsvinner når du laster den på nytt.',
    'Hvis du sender oss e-post eller skjemaet, bruker vi navn, e-postadresse, selskap, produkt og melding til å svare deg. Rettsgrunnlaget er personvernforordningens artikkel 6 nr. 1 bokstav b når meldingen inngår i å besvare henvendelsen din, og artikkel 6 nr. 1 bokstav f når vi tar vare på den lenge nok til å følge opp. Vi tar vare på den mens henvendelsen er åpen og sletter den når vi ikke lenger trenger den til det formålet. Du kan be om sletting på adressen ovenfor.',
  ],
  form: 'Kontaktskjemaet', formText: [
    'Når du trykker på Send, sender nettleseren din det du har skrevet, direkte til Saley, vårt eget salgssystem på saley.mrsoftware.dk. Vi lagrer det der som en henvendelse, slik at vi kan svare deg og følge opp. Microsoft Azure er vert for Saley i Sverige. Når du begynner på skjemaet, ber siden Saley om å gjøre seg klar. Den forespørselen inneholder ingenting av det du har skrevet. Siden lagrer ingenting i nettleseren din.',
    'For at ett nettverk ikke skal kunne sende en flom av meldinger, teller Saley meldingene fra nettverket du bruker. Saley lagrer bare en kode laget av den første delen av IP-adressen din, og erstatter tellingen når det kommer en melding i en senere time.',
  ],
  whatsappPoint: 'Hvis du skriver til oss på WhatsApp, bruker vi nummeret ditt, profilnavnet ditt og meldingene dine til å svare deg.',
  whatsappText: 'Hvis du skriver til oss på WhatsApp, mottar vi telefonnummeret ditt, profilnavnet ditt på WhatsApp og meldingene dine i appen WhatsApp Business, og vi bruker dem til å svare deg. Rettsgrunnlaget er det samme som for e-post. Vi lagrer samtalen mens henvendelsen er åpen og sletter den fra appen vår når vi ikke lenger trenger den til det formålet. WhatsApp Ireland Limited, som er en del av Meta, leverer tjenesten. WhatsApp behandler opplysningene dine etter sin egen personvernerklæring og kan overføre dem til land utenfor EU, blant annet USA. WhatsApp-knappene på sidene våre er bare lenker, og WhatsApp mottar ingenting fra sidene våre før du klikker på en av dem. På en produktside foreslår knappen også en første melding med produktets navn, og du kan endre den før du sender den. Du kan alltid sende oss e-post i stedet.',
  cookies: 'Informasjonskapsler og annonsetagger', cookiesText: [
    'Hvis du godtar annonser, laster disse sidene Meta Pixel fra Meta Platforms Ireland Ltd. Den forteller Meta hvilken side du besøker, hvilket produkt siden handler om, når du klikker for å sende oss e-post, og når du sender kontaktskjemaet og hvilket produkt du valgte i det, sammen med tekniske opplysninger om nettleseren og enheten din. Den sender ikke e-posten din eller noe annet du skriver til oss. Den setter informasjonskapselen _fbp og, hvis du kom fra en av annonsene våre, _fbc. Begge lagres i opptil 90 dager. Den lagrer også et notat i nettleserens lagring om hvilket nettsted du kom fra og når, under navnene lastExternalReferrer og lastExternalReferrerTime. Vi bruker pikselen til å måle annonsene våre på Facebook og Instagram og til å vise dem til personer som har besøkt sidene våre. Meta kan knytte besøket til det Meta allerede vet om deg, for eksempel hvis du er logget inn på Facebook eller Instagram, etter Metas egen personvernerklæring.',
    'MR software I/S og Meta er felles behandlingsansvarlige for å samle inn besøket, klikket og det at du sendte skjemaet, og gi det videre til Meta. Meta alene er ansvarlig for hva Meta gjør med opplysningene etterpå. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a. Meta kan overføre opplysningene til USA etter EU-U.S. Data Privacy Framework.',
    'Hvis du godtar statistikk eller annonser, laster disse sidene også Google Tag Manager fra Google Ireland Limited. Den starter taggene du har godtatt: de to første nedenfor hører til annonser, den tredje til statistikk. Google mottar IP-adressen din og tekniske opplysninger om nettleseren din når den lastes.',
    'Den første er LinkedIn Insight Tag fra LinkedIn Ireland Unlimited Company. Den forteller LinkedIn hvilken side du besøker, hvilken side du kom fra, og når du sender kontaktskjemaet, sammen med IP-adressen din, tidspunktet og tekniske opplysninger om nettleseren og enheten din. Den sender ikke e-posten din eller noe annet du skriver til oss. Den kan også lagre en identifikator, li_adsId, i nettleserens lager eller i en informasjonskapsel som lagres i opptil 180 dager. Hvis du kom fra en av LinkedIn-annonsene våre, kan den også sette informasjonskapslene li_fat_id, som lagres i opptil 30 dager, og li_giant, som lagres i opptil 7 dager. LinkedIn setter også egne informasjonskapsler på linkedin.com. Vi har slått av den delen av taggen som rapporterer klikk og tid på siden.',
    'Vi bruker taggen til å måle annonsene våre på LinkedIn og til å vise dem til personer som har besøkt sidene våre. LinkedIn kan knytte besøket til LinkedIn-profilen din. Vi ser bare tall for grupper, ikke hvem du er. LinkedIn er ansvarlig for sin egen bruk av opplysningene etter sin egen personvernerklæring, og kan overføre dem til land utenfor EU, inkludert USA, etter EU-kommisjonens standard personvernbestemmelser. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a.',
    'Den andre er Google Ads fra Google Ireland Limited. Den forteller Google hvilken side du besøker, og når du begynner på kontaktskjemaet og sender det, sammen med tekniske opplysninger om nettleseren og enheten din. Den sender ikke e-posten din eller noe annet du skriver til oss. Den setter informasjonskapselen _gcl_au og, hvis du kom fra en av annonsene våre, _gcl_aw. Begge lagres i opptil 90 dager. Den kan også lagre opplysninger om annonseklikket i nettleserens lager under navnet _gcl_ls. Vi bruker den til å måle annonsene våre på Google og til å vise dem til personer som har besøkt sidene våre. Google og MR software I/S er hver for seg ansvarlige for sin egen bruk av opplysningene, og Google kan knytte besøket til Google-kontoen din etter Googles egen personvernerklæring. Google kan overføre opplysningene til USA under EU-U.S. Data Privacy Framework. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a.',
    'Den tredje er Google Analytics fra Google Ireland Limited. Den forteller Google hvilke sider du besøker, og hvordan du kom til nettstedet, sammen med tekniske opplysninger om nettleseren og enheten din og omtrent hvor du befinner deg. Den kan også rapportere hva du gjør på en side, for eksempel at du ruller, klikker på en lenke som fører bort fra nettstedet, begynner på kontaktskjemaet og sender det. Den sender ikke e-posten din eller noe annet du skriver til oss. Den setter informasjonskapselen _ga og en informasjonskapsel med et navn som begynner med _ga_. Begge lagres i opptil to år. Vi bruker den til å se hvor mange som besøker sidene, og hvilke sider de leser, slik at vi kan gjøre nettstedet bedre. Vi ser bare tall, ikke hvem du er. Google behandler opplysningene på våre vegne og kan overføre dem til USA under EU-U.S. Data Privacy Framework. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a.',
    'Hvis du velger Bare nødvendige, lastes ingen av taggene, og ingenting sendes til Meta, LinkedIn eller Google. Med Velg selv kan du godta statistikk og annonser hver for seg. Du kan endre svaret når som helst med Innstillinger for informasjonskapsler nederst på forsiden. Hvis du trekker tilbake samtykket, fjerner vi informasjonskapslene og de lagrede opplysningene taggene har satt på dette nettstedet, og slutter å laste dem.',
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
  lead: 'Diese Richtlinie gilt für die öffentlichen Seiten auf mrsoftware.dk und für Kampagnen-E-Mails, die MR software I/S über Saley versendet. Der Abschnitt zur öffentlichen Website gilt ab dem 31. Dezember 2026.',
  short: 'Kurz gesagt', points: [
    'Wir verwenden Google Analytics, um zu sehen, wie die Website genutzt wird, und Anzeigen-Tags von Meta, LinkedIn und Google, um unsere Anzeigen zu messen und zu zeigen, aber nur, wenn Sie das zulassen. Bis dahin setzen die öffentlichen Seiten keine Cookies und senden nichts an Meta, LinkedIn oder Google.',
    'Wir verkaufen Ihre Angaben nicht. Die Startseite lädt außerdem ein kleines Skript für KI-Assistenten, und es sendet nichts.',
    'Wenn Sie uns eine E-Mail schreiben oder das Formular senden, verwenden wir Ihre Angaben, um Ihnen zu antworten.',
    'Wir senden Saley-Kampagnen-E-Mails mit Ihrer Einwilligung. Sie können sich über den Link in jeder Kampagnen-E-Mail abmelden.',
    `Sie können verlangen, einzusehen, zu berichtigen oder zu löschen, was wir speichern. Schreiben Sie an ${contact}.`,
  ],
  site: 'Die öffentliche Website', siteText: [
    `${company}, Dänemark, USt-IdNr. DK46743091, ist Verantwortlicher für die öffentlichen Seiten. Schreiben Sie an ${mail}.`,
    '<span id="parcel">Die separate Seite zur Sendungsverfolgung ist von den folgenden Angaben zu Skripten und Werbe-Tags ausgenommen. Wenn sie verfügbar ist, lädt sie nur unseren Code für Suche und Karte. Wenn Sie bestätigen und absenden, übermitteln wir die Sendungsnummer, den gewählten Paketdienst und ggf. die Postleitzahl an 17TRACK, um Meldungen abzurufen. Unsere Website speichert die Abfrage nicht und gibt sie nicht an Werbe-Tags weiter. MR software I/S bittet Sie vor jeder Abfrage um Ihre Einwilligung. Sie können das Häkchen vor dem Absenden entfernen.</span>',
    'Auf der übrigen Website lädt jede Seite ein kleines Skript, das fragt, ob Sie Google Analytics und unsere Anzeigen-Tags zulassen, und Ihre Antwort im Browser speichert. Die Antwort wird weder an uns noch an jemand anderen gesendet. Diese Seiten laden außerdem ein kleines Skript, das Teile der Seite beim Scrollen ruhig bewegt. Es speichert nichts und sendet nichts. Die Startseite lädt außerdem ein kleines Skript. Es lässt einen KI-Assistenten in Ihrem eigenen Browser, falls Sie einen verwenden, die Produkte und Kontaktdaten lesen, die die Seite zeigt. Es speichert nichts und sendet nichts an uns oder an jemand anderen. Die Kontaktseite lädt außerdem ein kleines Skript, das das Formular sendet. Diese Seiten laden keine weiteren Skripte, außer Sie lassen sie zu. KI-Agenten können dieselben Produkte und Kontaktdaten auch von zwei Maschinenadressen der Website lesen, /mcp und /a2a. Sie antworten aus dem Seitentext und behalten nichts, was ein Agent sendet. Wenn Sie Cookies auf einer früheren Version der Website zugelassen haben, können sie noch in Ihrem Browser liegen, und Sie können sie dort löschen. Microsoft Azure hostet die Website in Schweden und kann ein technisches Verbindungsprotokoll führen, etwa die angeforderte Adresse und die Uhrzeit. Wir verwenden dieses Protokoll nicht, um wiederkehrende Besucher zu erkennen, und wir verkaufen es nicht.',
    'Die Startseite enthält einen interaktiven Beispielauftrag. Änderungen bleiben auf der Seite und verschwinden beim Neuladen.',
    'Wenn Sie uns eine E-Mail schreiben oder das Formular senden, verwenden wir Name, E-Mail-Adresse, Unternehmen, Produkt und Nachricht, um Ihnen zu antworten. Rechtsgrundlage ist Artikel 6 Absatz 1 Buchstabe b der Datenschutz-Grundverordnung, wenn die Nachricht Teil der Beantwortung Ihrer Anfrage ist, und Artikel 6 Absatz 1 Buchstabe f, wenn wir sie lange genug aufbewahren, um nachzufassen. Wir bewahren sie auf, solange die Anfrage offen ist, und löschen sie, wenn wir sie für diesen Zweck nicht mehr brauchen. Sie können die Löschung unter der oben genannten Adresse verlangen.',
  ],
  form: 'Das Kontaktformular', formText: [
    'Wenn Sie auf Senden drücken, sendet Ihr Browser das, was Sie geschrieben haben, direkt an Saley, unser eigenes Vertriebssystem unter saley.mrsoftware.dk. Wir speichern es dort als Anfrage, damit wir Ihnen antworten und nachfassen können. Microsoft Azure hostet Saley in Schweden. Wenn Sie mit dem Formular beginnen, teilt die Seite Saley mit, dass es sich bereit machen soll. Diese Mitteilung enthält nichts von dem, was Sie geschrieben haben. Die Seite speichert nichts in Ihrem Browser.',
    'Damit ein einzelnes Netzwerk nicht massenhaft Nachrichten senden kann, zählt Saley die Nachrichten aus dem Netzwerk, das Sie verwenden. Saley speichert nur einen Code, der aus dem ersten Teil Ihrer IP-Adresse gebildet wird, und ersetzt die Zählung, wenn in einer späteren Stunde eine Nachricht eingeht.',
  ],
  whatsappPoint: 'Wenn Sie uns über WhatsApp schreiben, verwenden wir Ihre Nummer, Ihren Profilnamen und Ihre Nachrichten, um Ihnen zu antworten.',
  whatsappText: 'Wenn Sie uns über WhatsApp schreiben, erhalten wir Ihre Telefonnummer, Ihren WhatsApp-Profilnamen und Ihre Nachrichten in der App WhatsApp Business und verwenden sie, um Ihnen zu antworten. Die Rechtsgrundlage ist dieselbe wie bei E-Mail. Wir speichern das Gespräch, solange die Anfrage offen ist, und löschen es aus unserer App, wenn wir es für diesen Zweck nicht mehr brauchen. WhatsApp Ireland Limited, Teil von Meta, stellt den Dienst bereit. WhatsApp verarbeitet Ihre Angaben nach der eigenen Datenschutzrichtlinie und kann sie in Länder außerhalb der EU übermitteln, darunter die USA. Die WhatsApp-Schaltflächen auf unseren Seiten sind nur Links, und WhatsApp erhält nichts von unseren Seiten, bevor Sie auf eine davon klicken. Auf einer Produktseite schlägt die Schaltfläche auch eine erste Nachricht mit dem Namen des Produkts vor, die Sie vor dem Senden ändern können. Sie können uns jederzeit stattdessen eine E-Mail schreiben.',
  cookies: 'Cookies und Anzeigen-Tags', cookiesText: [
    'Wenn Sie Anzeigen akzeptieren, laden diese Seiten das Meta-Pixel von Meta Platforms Ireland Ltd. Es teilt Meta mit, welche Seite Sie besuchen, um welches Produkt es auf der Seite geht, wann Sie klicken, um uns eine E-Mail zu schreiben, und wann Sie das Kontaktformular senden und welches Produkt Sie darin gewählt haben, zusammen mit technischen Angaben zu Browser und Gerät. Es sendet weder Ihre E-Mail noch etwas anderes, das Sie uns schreiben. Es setzt das Cookie _fbp und, wenn Sie von einer unserer Anzeigen kamen, _fbc. Beide werden bis zu 90 Tage gespeichert. Es speichert außerdem im Speicher Ihres Browsers, von welcher Website Sie kamen und wann, unter den Namen lastExternalReferrer und lastExternalReferrerTime. Wir verwenden das Pixel, um unsere Anzeigen auf Facebook und Instagram zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. Meta kann den Besuch mit dem verknüpfen, was Meta bereits über Sie weiß, zum Beispiel wenn Sie bei Facebook oder Instagram angemeldet sind, nach Metas eigener Datenschutzrichtlinie.',
    'MR software I/S und Meta sind gemeinsam Verantwortliche dafür, den Besuch, den Klick und die Tatsache, dass Sie das Formular gesendet haben, zu erfassen und an Meta weiterzugeben. Meta allein ist verantwortlich für das, was Meta danach mit den Daten tut. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung. Meta kann die Daten in die USA übermitteln, nach dem EU-U.S. Data Privacy Framework.',
    'Wenn Sie Statistik oder Anzeigen akzeptieren, laden diese Seiten außerdem Google Tag Manager von Google Ireland Limited. Er startet die Tags, die Sie akzeptiert haben: Die ersten beiden unten gehören zu Anzeigen, das dritte zur Statistik. Google erhält Ihre IP-Adresse und technische Angaben zu Ihrem Browser, wenn er geladen wird.',
    'Das erste ist das LinkedIn Insight Tag von LinkedIn Ireland Unlimited Company. Es teilt LinkedIn mit, welche Seite Sie besuchen, von welcher Seite Sie kamen und wann Sie das Kontaktformular senden, zusammen mit Ihrer IP-Adresse, der Uhrzeit und technischen Angaben zu Browser und Gerät. Es sendet weder Ihre E-Mail noch etwas anderes, das Sie uns schreiben. Es kann außerdem eine Kennung, li_adsId, im Speicher Ihres Browsers oder in einem Cookie speichern, das bis zu 180 Tage gilt. Wenn Sie von einer unserer LinkedIn-Anzeigen kamen, kann es außerdem die Cookies li_fat_id, gespeichert bis zu 30 Tage, und li_giant, gespeichert bis zu 7 Tage, setzen. LinkedIn setzt außerdem eigene Cookies auf linkedin.com. Wir haben den Teil des Tags abgeschaltet, der Klicks und Verweildauer auf der Seite meldet.',
    'Wir verwenden das Tag, um unsere Anzeigen auf LinkedIn zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. LinkedIn kann den Besuch mit Ihrem LinkedIn-Profil verknüpfen. Wir sehen nur Zahlen für Gruppen, nicht wer Sie sind. LinkedIn ist für die eigene Nutzung der Daten nach der eigenen Datenschutzrichtlinie verantwortlich und kann sie in Länder außerhalb der EU übermitteln, einschließlich der USA, nach den Standardvertragsklauseln der Europäischen Kommission. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung.',
    'Das zweite ist Google Ads von Google Ireland Limited. Es teilt Google mit, welche Seite Sie besuchen und wann Sie das Kontaktformular beginnen und senden, zusammen mit technischen Angaben zu Browser und Gerät. Es sendet weder Ihre E-Mail noch etwas anderes, das Sie uns schreiben. Es setzt das Cookie _gcl_au und, wenn Sie von einer unserer Anzeigen kamen, _gcl_aw. Beide werden bis zu 90 Tage gespeichert. Es kann außerdem Angaben zum Anzeigenklick im Speicher Ihres Browsers unter dem Namen _gcl_ls speichern. Wir verwenden es, um unsere Anzeigen bei Google zu messen und sie Menschen zu zeigen, die unsere Seiten besucht haben. Google und MR software I/S sind jeweils für die eigene Nutzung der Daten verantwortlich, und Google kann den Besuch mit Ihrem Google-Konto verknüpfen, nach Googles eigener Datenschutzrichtlinie. Google kann die Daten in die USA übermitteln, und zwar unter dem EU-U.S. Data Privacy Framework. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung.',
    'Das dritte ist Google Analytics von Google Ireland Limited. Es teilt Google mit, welche Seiten Sie besuchen und wie Sie auf die Website gekommen sind, zusammen mit technischen Angaben zu Browser und Gerät und Ihrem ungefähren Standort. Es kann auch melden, was Sie auf einer Seite tun, zum Beispiel scrollen, auf einen Link klicken, der von der Website wegführt, das Kontaktformular beginnen und senden. Es sendet weder Ihre E-Mail noch etwas anderes, das Sie uns schreiben. Es setzt das Cookie _ga und ein Cookie, dessen Name mit _ga_ beginnt. Beide werden bis zu zwei Jahre gespeichert. Wir verwenden es, um zu sehen, wie viele Menschen die Seiten besuchen und welche Seiten sie lesen, damit wir die Website verbessern können. Wir sehen nur Zahlen, nicht wer Sie sind. Google verarbeitet die Daten in unserem Auftrag und kann sie im Rahmen des EU-U.S. Data Privacy Framework in die USA übermitteln. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung.',
    'Wenn Sie Nur notwendige wählen, wird keines der Tags geladen und nichts an Meta, LinkedIn oder Google gesendet. Mit Selbst auswählen können Sie Statistik und Anzeigen getrennt akzeptieren. Sie können Ihre Antwort jederzeit über Cookie-Einstellungen am Fuß der Startseite ändern. Wenn Sie Ihre Einwilligung widerrufen, entfernen wir die Cookies und gespeicherten Angaben, die die Tags auf dieser Website gesetzt haben, und laden sie nicht mehr.',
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
  lead: 'Tämä käytäntö koskee sivuston mrsoftware.dk julkisia sivuja ja kampanjasähköposteja, joita MR software I/S lähettää Saleyn kautta. Julkista sivustoa koskeva osio on voimassa 31. joulukuuta 2026 alkaen.',
  short: 'Lyhyesti', points: [
    'Käytämme Google Analyticsia nähdäksemme, miten sivustoa käytetään, sekä Metan, LinkedInin ja Googlen mainostunnisteita mainostemme mittaamiseen ja näyttämiseen, mutta vain jos sallit sen. Siihen asti julkiset sivut eivät aseta evästeitä eivätkä lähetä mitään Metalle, LinkedInille tai Googlelle.',
    'Emme myy tietojasi. Etusivu lataa myös pienen skriptin tekoälyavustajia varten, eikä se lähetä mitään.',
    'Jos lähetät meille sähköpostia tai lomakkeen, käytämme kirjoittamaasi vastataksemme sinulle.',
    'Lähetämme Saley-kampanjasähköposteja suostumuksellasi. Voit peruuttaa tilauksen kunkin kampanjasähköpostin linkistä.',
    `Voit pyytää näkemään, oikaisemaan tai poistamaan hallussamme olevat tiedot. Kirjoita osoitteeseen ${contact}.`,
  ],
  site: 'Julkinen sivusto', siteText: [
    `${company}, Tanska, ALV-nro DK46743091, on julkisten sivujen rekisterinpitäjä. Kirjoita osoitteeseen ${mail}.`,
    '<span id="parcel">Erillinen paketinseurantasivu on poikkeus alla kuvatuista skripteistä ja mainostunnisteista. Kun sivu on käytettävissä, se lataa vain oman haku- ja karttakoodimme. Kun vahvistat ja lähetät, välitämme seurantatunnuksen, valitun kuljetusyhtiön ja mahdollisen postinumeron 17TRACKille tapahtumien hakemiseksi. Sivustomme ei tallenna hakua eikä lähetä sitä mainostunnisteille. MR software I/S pyytää suostumuksesi jokaiseen hakuun. Voit poistaa valinnan ennen lähettämistä.</span>',
    'Muualla sivustossa jokainen sivu lataa pienen skriptin, joka kysyy, sallitko Google Analyticsin ja mainostunnisteemme, ja muistaa vastauksesi selaimessasi. Vastausta ei lähetetä meille eikä kenellekään muulle. Nämä sivut lataavat myös pienen skriptin, joka liikuttaa sivun osia rauhallisesti, kun vierität sivua. Se ei tallenna eikä lähetä mitään. Etusivu lataa myös pienen skriptin. Se antaa oman selaimesi tekoälyavustajan, jos käytät sellaista, lukea tuotteet ja yhteystiedot, jotka sivu näyttää. Se ei tallenna mitään eikä lähetä mitään meille eikä kenellekään muulle. Yhteydenottosivu lataa myös pienen skriptin, joka lähettää lomakkeen. Nämä sivut eivät lataa muita skriptejä, ellet salli niitä. Tekoälyagentit voivat lukea samat tuotteet ja yhteystiedot myös sivuston kahdesta koneosoitteesta, /mcp ja /a2a. Ne vastaavat sivun tekstin perusteella eivätkä säilytä mitään, mitä agentti lähettää. Jos sallit evästeet sivuston aiemmassa versiossa, ne voivat yhä olla selaimessasi, ja voit poistaa ne sieltä. Microsoft Azure isännöi sivustoa Ruotsissa ja voi pitää teknistä yhteyslokia, kuten pyydettyä osoitetta ja aikaa. Emme käytä lokia palaavan kävijän tunnistamiseen, emmekä myy sitä.',
    'Etusivulla on vuorovaikutteinen esimerkkitilaus. Muutokset pysyvät sivulla ja häviävät, kun lataat sen uudelleen.',
    'Jos lähetät meille sähköpostia tai lomakkeen, käytämme nimeä, sähköpostiosoitetta, yritystä, tuotetta ja viestiä vastataksemme sinulle. Oikeusperuste on yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan b alakohta, kun viesti liittyy kyselyysi vastaamiseen, ja 6 artiklan 1 kohdan f alakohta, kun säilytämme sitä tarpeeksi kauan seurantaa varten. Säilytämme sitä, kun kysely on avoin, ja poistamme sen, kun emme enää tarvitse sitä tähän tarkoitukseen. Voit pyytää poistoa yllä olevasta osoitteesta.',
  ],
  form: 'Yhteydenottolomake', formText: [
    'Kun painat Lähetä, selaimesi lähettää kirjoittamasi suoraan Saleyhin, omaan myyntijärjestelmäämme osoitteessa saley.mrsoftware.dk. Tallennamme sen sinne yhteydenottona, jotta voimme vastata sinulle ja palata asiaan. Microsoft Azure isännöi Saleyta Ruotsissa. Kun aloitat lomakkeen täyttämisen, sivu pyytää Saleyta valmistautumaan. Pyyntö ei sisällä mitään kirjoittamaasi. Sivu ei tallenna mitään selaimeesi.',
    'Jotta yksi verkko ei voi lähettää viestitulvaa, Saley laskee viestit, jotka tulevat käyttämästäsi verkosta. Se säilyttää vain koodin, joka muodostetaan IP-osoitteesi alkuosasta, ja korvaa laskurin, kun viesti saapuu myöhemmän tunnin aikana.',
  ],
  whatsappPoint: 'Jos kirjoitat meille WhatsAppissa, käytämme numeroasi, profiilinimeäsi ja viestejäsi vastataksemme sinulle.',
  whatsappText: 'Jos kirjoitat meille WhatsAppissa, saamme puhelinnumerosi, WhatsApp-profiilinimesi ja viestisi WhatsApp Business -sovellukseen ja käytämme niitä vastataksemme sinulle. Oikeusperuste on sama kuin sähköpostissa. Säilytämme keskustelun, kun kysely on auki, ja poistamme sen sovelluksestamme, kun emme enää tarvitse sitä tähän tarkoitukseen. Palvelun tarjoaa WhatsApp Ireland Limited, joka on osa Metaa. WhatsApp käsittelee tietojasi oman tietosuojakäytäntönsä mukaisesti ja voi siirtää niitä EU:n ulkopuolisiin maihin, myös Yhdysvaltoihin. Sivujemme WhatsApp-painikkeet ovat vain linkkejä, eikä WhatsApp saa sivuiltamme mitään ennen kuin napsautat jotakin niistä. Tuotesivulla painike myös ehdottaa ensimmäistä viestiä, jossa on tuotteen nimi, ja voit muuttaa sitä ennen lähettämistä. Voit aina lähettää meille sähköpostia sen sijaan.',
  cookies: 'Evästeet ja mainostunnisteet', cookiesText: [
    'Jos hyväksyt mainokset, nämä sivut lataavat Meta Pixelin, jonka tarjoaa Meta Platforms Ireland Ltd. Se kertoo Metalle, millä sivulla käyt, mistä tuotteesta sivu kertoo, milloin napsautat lähettääksesi meille sähköpostia, ja milloin lähetät yhteydenottolomakkeen ja minkä tuotteen valitsit siinä, sekä teknisiä tietoja selaimestasi ja laitteestasi. Se ei lähetä sähköpostiasi eikä mitään muuta, mitä kirjoitat meille. Se asettaa evästeen _fbp ja, jos tulit jostakin mainoksestamme, evästeen _fbc. Molempia säilytetään enintään 90 päivää. Se tallentaa myös selaimesi muistiin tiedon siitä, miltä sivustolta tulit ja milloin, nimillä lastExternalReferrer ja lastExternalReferrerTime. Käytämme pikseliä mainostemme mittaamiseen Facebookissa ja Instagramissa ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. Meta voi yhdistää käynnin siihen, mitä Meta jo tietää sinusta, esimerkiksi jos olet kirjautunut Facebookiin tai Instagramiin, Metan oman tietosuojakäytännön mukaisesti.',
    'MR software I/S ja Meta ovat yhteisrekisterinpitäjiä käyntiä, napsautusta ja lomakkeen lähettämistä koskevien tietojen keräämisessä ja välittämisessä Metalle. Meta yksin vastaa siitä, mitä Meta tekee tiedoilla sen jälkeen. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla. Meta voi siirtää tiedot Yhdysvaltoihin EU-U.S. Data Privacy Frameworkin mukaisesti.',
    'Jos hyväksyt tilastot tai mainokset, nämä sivut lataavat myös Google Tag Managerin, jonka tarjoaa Google Ireland Limited. Se käynnistää hyväksymäsi tunnisteet: alla olevista kaksi ensimmäistä kuuluu mainoksiin ja kolmas tilastoihin. Google saa IP-osoitteesi ja teknisiä tietoja selaimestasi, kun se ladataan.',
    'Ensimmäinen on LinkedIn Insight Tag, jonka tarjoaa LinkedIn Ireland Unlimited Company. Se kertoo LinkedInille, millä sivulla käyt, miltä sivulta tulit ja milloin lähetät yhteydenottolomakkeen, sekä IP-osoitteesi, ajan ja teknisiä tietoja selaimestasi ja laitteestasi. Se ei lähetä sähköpostiasi eikä mitään muuta, mitä kirjoitat meille. Se voi myös säilyttää tunnisteen li_adsId selaimesi tallennustilassa tai evästeessä, jota säilytetään enintään 180 päivää. Jos tulit jostakin LinkedIn-mainoksestamme, se voi myös asettaa evästeet li_fat_id, jota säilytetään enintään 30 päivää, ja li_giant, jota säilytetään enintään 7 päivää. LinkedIn asettaa myös omia evästeitään sivustolla linkedin.com. Olemme kytkeneet pois tunnisteen osan, joka raportoi napsautukset ja sivulla vietetyn ajan.',
    'Käytämme tunnistetta mainostemme mittaamiseen LinkedInissä ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. LinkedIn voi yhdistää käynnin LinkedIn-profiiliisi. Näemme vain ryhmäkohtaisia lukuja, emme sitä, kuka olet. LinkedIn vastaa tietojen omasta käytöstään oman tietosuojakäytäntönsä mukaisesti ja voi siirtää niitä EU:n ulkopuolisiin maihin, myös Yhdysvaltoihin, Euroopan komission vakiosopimuslausekkeiden mukaisesti. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla.',
    'Toinen on Google Ads, jonka tarjoaa Google Ireland Limited. Se kertoo Googlelle, millä sivulla käyt ja milloin aloitat yhteydenottolomakkeen täyttämisen ja lähetät sen, sekä teknisiä tietoja selaimestasi ja laitteestasi. Se ei lähetä sähköpostiasi eikä mitään muuta, mitä kirjoitat meille. Se asettaa evästeen _gcl_au ja, jos tulit jostakin mainoksestamme, evästeen _gcl_aw. Molempia säilytetään enintään 90 päivää. Se voi myös säilyttää mainosnapsautuksen tiedot selaimesi tallennustilassa nimellä _gcl_ls. Käytämme sitä mainostemme mittaamiseen Googlessa ja niiden näyttämiseen ihmisille, jotka ovat käyneet sivuillamme. Google ja MR software I/S vastaavat kukin tietojen omasta käytöstään, ja Google voi yhdistää käynnin Google-tiliisi Googlen oman tietosuojakäytännön mukaisesti. Google voi siirtää tiedot Yhdysvaltoihin EU-U.S. Data Privacy Frameworkin nojalla. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla.',
    'Kolmas on Google Analytics, jonka tarjoaa Google Ireland Limited. Se kertoo Googlelle, millä sivuilla käyt ja miten tulit sivustolle, sekä teknisiä tietoja selaimestasi ja laitteestasi ja likimääräisen sijaintisi. Se voi myös kertoa, mitä teet sivulla, esimerkiksi kun vierität, napsautat sivustolta pois vievää linkkiä, aloitat yhteydenottolomakkeen täyttämisen ja lähetät sen. Se ei lähetä sähköpostiasi eikä mitään muuta, mitä kirjoitat meille. Se asettaa evästeen _ga ja evästeen, jonka nimi alkaa merkeillä _ga_. Molempia säilytetään enintään kaksi vuotta. Käytämme sitä nähdäksemme, kuinka moni käy sivuilla ja mitä sivuja luetaan, jotta voimme parantaa sivustoa. Näemme vain lukuja, emme sitä, kuka olet. Google käsittelee tiedot meidän puolestamme ja voi siirtää niitä Yhdysvaltoihin EU-U.S. Data Privacy Framework -järjestelyn nojalla. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla.',
    'Jos valitset Vain välttämättömät, mitään tunnisteita ei ladata eikä mitään lähetetä Metalle, LinkedInille tai Googlelle. Valitse itse -kohdassa voit hyväksyä tilastot ja mainokset erikseen. Voit muuttaa vastaustasi milloin tahansa Evästeasetukset-kohdasta etusivun alalaidassa. Jos peruutat suostumuksesi, poistamme evästeet ja tallennetut tiedot, jotka tunnisteet asettivat tälle sivustolle, ja lopetamme niiden lataamisen.',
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
  lead: 'Dit beleid geldt voor de openbare pagina’s op mrsoftware.dk en voor campagne-e-mails die MR software I/S via Saley verstuurt. Het deel over de openbare site geldt vanaf 31 december 2026.',
  short: 'In het kort', points: [
    'We gebruiken Google Analytics om te zien hoe de site wordt gebruikt, en advertentietags van Meta, LinkedIn en Google om onze advertenties te meten en te tonen, maar alleen als je dat toestaat. Tot die tijd plaatsen de openbare pagina’s geen cookies en sturen ze niets naar Meta, LinkedIn of Google.',
    'We verkopen je gegevens niet. De startpagina laadt ook een klein script voor AI-assistenten, en dat stuurt niets.',
    'Als je ons mailt of het formulier verstuurt, gebruiken we wat je schrijft om je te antwoorden.',
    'We sturen Saley-campagne-e-mails met jouw toestemming. Je kunt je afmelden via de link in elke campagne-e-mail.',
    `Je kunt vragen om in te zien, te corrigeren of te wissen wat we bewaren. Schrijf naar ${contact}.`,
  ],
  site: 'De openbare website', siteText: [
    `${company}, Denemarken, btw DK46743091, is de verwerkingsverantwoordelijke voor de openbare pagina’s. Schrijf naar ${mail}.`,
    '<span id="parcel">De aparte pagina voor het volgen van pakketten is een uitzondering op de onderstaande beschrijvingen van scripts en advertentietags. Als die pagina beschikbaar is, laadt deze alleen onze zoek- en kaartcode. Na bevestiging en verzending delen we het trackingnummer, de gekozen vervoerder en de eventuele postcode met 17TRACK om scans op te halen. Onze website bewaart de zoekopdracht niet en geeft deze niet door aan advertentietags. MR software I/S vraagt je toestemming voor elke zoekopdracht. Je kunt het vinkje voor het verzenden weghalen.</span>',
    'Op de rest van de website laadt elke pagina een klein script dat vraagt of je Google Analytics en onze advertentietags toestaat en je antwoord in je browser onthoudt. Het antwoord wordt niet naar ons of naar iemand anders gestuurd. Deze pagina’s laden ook een klein script dat delen van de pagina rustig laat bewegen terwijl je scrolt. Het slaat niets op en stuurt niets. De startpagina laadt ook een klein script. Dat laat een AI-assistent in je eigen browser, als je er een gebruikt, de producten en contactgegevens lezen die de pagina toont. Het slaat niets op en stuurt niets naar ons of naar iemand anders. De contactpagina laadt ook een klein script, dat het formulier verstuurt. Deze pagina’s laden geen andere scripts, tenzij je ze toestaat. AI-agenten kunnen dezelfde producten en contactgegevens ook lezen via twee machineadressen op de site, /mcp en /a2a. Ze antwoorden vanuit de paginatekst en bewaren niets wat een agent stuurt. Als je cookies op een eerdere versie van de site hebt toegestaan, kunnen die nog in je browser staan, en je kunt ze daar wissen. Microsoft Azure host de site in Zweden en kan een technisch verbindingslogboek bijhouden, zoals het gevraagde adres en het tijdstip. We gebruiken dat logboek niet om een terugkerende bezoeker te herkennen, en we verkopen het niet.',
    'De startpagina bevat een interactieve voorbeeldorder. Wijzigingen blijven op de pagina en verdwijnen als u de pagina opnieuw laadt.',
    'Als je ons mailt of het formulier verstuurt, gebruiken we de naam, het e-mailadres, het bedrijf, het product en het bericht om je te antwoorden. De rechtsgrond is artikel 6, lid 1, onder b, van de Algemene Verordening Gegevensbescherming wanneer het bericht deel uitmaakt van het beantwoorden van je vraag, en artikel 6, lid 1, onder f, wanneer we het lang genoeg bewaren om op te volgen. We bewaren het zolang de vraag openstaat en wissen het wanneer we het niet meer nodig hebben voor dat doel. Je kunt om wissing vragen op het adres hierboven.',
  ],
  form: 'Het contactformulier', formText: [
    'Als je op Verstuur drukt, stuurt je browser wat je hebt geschreven rechtstreeks naar Saley, ons eigen verkoopsysteem op saley.mrsoftware.dk. We bewaren het daar als aanvraag, zodat we je kunnen antwoorden en kunnen opvolgen. Microsoft Azure host Saley in Zweden. Als je aan het formulier begint, vraagt de pagina Saley om zich klaar te maken. Dat verzoek bevat niets van wat je hebt geschreven. De pagina bewaart niets in je browser.',
    'Om te voorkomen dat één netwerk een stortvloed aan berichten stuurt, telt Saley de berichten van het netwerk dat je gebruikt. Saley bewaart alleen een code die is gemaakt van het eerste deel van je IP-adres, en vervangt de telling wanneer er in een later uur een bericht binnenkomt.',
  ],
  whatsappPoint: 'Als je ons via WhatsApp schrijft, gebruiken we je nummer, profielnaam en berichten om je te antwoorden.',
  whatsappText: 'Als je ons via WhatsApp schrijft, ontvangen we je telefoonnummer, je WhatsApp-profielnaam en je berichten in de app WhatsApp Business, en gebruiken we ze om je te antwoorden. De rechtsgrond is dezelfde als bij e-mail. We bewaren het gesprek zolang de vraag openstaat en verwijderen het uit onze app wanneer we het daarvoor niet meer nodig hebben. WhatsApp Ireland Limited, onderdeel van Meta, levert de dienst. WhatsApp verwerkt je gegevens volgens het eigen privacybeleid en kan ze doorgeven aan landen buiten de EU, waaronder de Verenigde Staten. De WhatsApp-knoppen op onze pagina’s zijn alleen links, en WhatsApp ontvangt niets van onze pagina’s tot je op een ervan klikt. Op een productpagina stelt de knop ook een eerste bericht met de naam van het product voor, en je kunt dat wijzigen voordat je het verstuurt. Je kunt ons altijd in plaats daarvan e-mailen.',
  cookies: 'Cookies en advertentietags', cookiesText: [
    'Als je advertenties accepteert, laden deze pagina’s de Meta Pixel van Meta Platforms Ireland Ltd. Die vertelt Meta welke pagina je bezoekt, over welk product de pagina gaat, wanneer je klikt om ons te mailen, en wanneer je het contactformulier verstuurt en welk product je daarin hebt gekozen, samen met technische gegevens over je browser en apparaat. Hij stuurt je e-mail niet en ook niets anders dat je ons schrijft. Hij plaatst de cookie _fbp en, als je van een van onze advertenties kwam, _fbc. Beide worden tot 90 dagen bewaard. Hij bewaart ook een notitie in de opslag van je browser over de site waar je vandaan kwam en wanneer, onder de namen lastExternalReferrer en lastExternalReferrerTime. We gebruiken de pixel om onze advertenties op Facebook en Instagram te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. Meta kan het bezoek koppelen aan wat Meta al over je weet, bijvoorbeeld als je bent ingelogd op Facebook of Instagram, volgens het eigen privacybeleid van Meta.',
    'MR software I/S en Meta zijn gezamenlijk verwerkingsverantwoordelijken voor het verzamelen van het bezoek, de klik en het feit dat je het formulier hebt verstuurd, en het doorgeven daarvan aan Meta. Meta alleen is verantwoordelijk voor wat Meta daarna met de gegevens doet. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming. Meta kan de gegevens doorgeven aan de Verenigde Staten onder het EU-U.S. Data Privacy Framework.',
    'Als je statistieken of advertenties accepteert, laden deze pagina’s ook Google Tag Manager van Google Ireland Limited. Die start de tags die je hebt geaccepteerd: de eerste twee hieronder horen bij advertenties, de derde bij statistieken. Google ontvangt je IP-adres en technische gegevens over je browser wanneer die wordt geladen.',
    'De eerste is de LinkedIn Insight Tag van LinkedIn Ireland Unlimited Company. Die vertelt LinkedIn welke pagina je bezoekt, van welke pagina je kwam en wanneer je het contactformulier verstuurt, samen met je IP-adres, het tijdstip en technische gegevens over je browser en apparaat. Hij stuurt je e-mail niet en ook niets anders dat je ons schrijft. Hij kan ook een identificatie, li_adsId, bewaren in de opslag van je browser of in een cookie die tot 180 dagen wordt bewaard. Als je van een van onze LinkedIn-advertenties kwam, kan hij ook de cookies li_fat_id, bewaard tot 30 dagen, en li_giant, bewaard tot 7 dagen, plaatsen. LinkedIn plaatst ook eigen cookies op linkedin.com. We hebben het deel van de tag uitgeschakeld dat klikken en tijd op de pagina rapporteert.',
    'We gebruiken de tag om onze advertenties op LinkedIn te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. LinkedIn kan het bezoek koppelen aan je LinkedIn-profiel. Wij zien alleen cijfers voor groepen, niet wie je bent. LinkedIn is verantwoordelijk voor het eigen gebruik van de gegevens volgens het eigen privacybeleid, en kan ze doorgeven aan landen buiten de EU, waaronder de Verenigde Staten, onder de standaardcontractbepalingen van de Europese Commissie. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming.',
    'De tweede is Google Ads van Google Ireland Limited. Die vertelt Google welke pagina je bezoekt, en wanneer je aan het contactformulier begint en het verstuurt, samen met technische gegevens over je browser en apparaat. Hij stuurt je e-mail niet en ook niets anders dat je ons schrijft. Hij plaatst de cookie _gcl_au en, als je van een van onze advertenties kwam, _gcl_aw. Beide worden tot 90 dagen bewaard. Hij kan ook gegevens van de advertentieklik bewaren in de opslag van je browser, onder de naam _gcl_ls. We gebruiken hem om onze advertenties op Google te meten en ze te tonen aan mensen die onze pagina’s hebben bezocht. Google en MR software I/S zijn elk verantwoordelijk voor hun eigen gebruik van de gegevens, en Google kan het bezoek koppelen aan je Google-account volgens het eigen privacybeleid van Google. Google kan de gegevens doorgeven aan de Verenigde Staten onder het EU-U.S. Data Privacy Framework. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming.',
    'De derde is Google Analytics van Google Ireland Limited. Die vertelt Google welke pagina’s je bezoekt en hoe je op de site bent gekomen, samen met technische gegevens over je browser en apparaat en waar je je ongeveer bevindt. Hij kan ook melden wat je op een pagina doet, zoals scrollen, klikken op een link die van de site wegleidt, en aan het contactformulier beginnen en het versturen. Hij stuurt je e-mail niet en ook niets anders dat je ons schrijft. Hij plaatst de cookie _ga en een cookie waarvan de naam begint met _ga_. Beide worden tot twee jaar bewaard. We gebruiken hem om te zien hoeveel mensen de pagina’s bezoeken en welke pagina’s ze lezen, zodat we de site kunnen verbeteren. We zien alleen cijfers, niet wie je bent. Google verwerkt de gegevens namens ons en kan ze doorgeven aan de Verenigde Staten op grond van het EU-U.S. Data Privacy Framework. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming.',
    'Als je Alleen noodzakelijke kiest, wordt geen van de tags geladen en wordt niets naar Meta, LinkedIn of Google gestuurd. Met Zelf kiezen kun je statistieken en advertenties apart accepteren. Je kunt je antwoord altijd wijzigen via Cookie-instellingen onderaan de startpagina. Als je je toestemming intrekt, verwijderen we de cookies en de opgeslagen gegevens die de tags op deze site hebben geplaatst en stoppen we met het laden ervan.',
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

// Fixed labels for the illustrative order. The CMS still owns the public headline and product copy.
// What the cookie question and the privacy policy say instead while openAiAds (azure-minimum-pages.mjs) is on. point and
// refusal take the place of the policy's first point and its last paragraph about cookies; pixel and shop are added.
export const openAiCopy = {
  en: {
    consentText: 'May we use cookies from Meta, LinkedIn, Google and OpenAI? They let us see how the site is used and which of our ads work, and show the ads to you there. The four companies learn which pages you visit and when you contact us. You can change your answer at any time.',
    adsText: 'Meta, LinkedIn and Google Ads measure our ads and show them to you there. OpenAI measures our ads in ChatGPT.',
    point: 'We use Google Analytics to see how the site is used, and ad tags from Meta, LinkedIn, Google and OpenAI to measure and show our ads, but only if you allow it. Until you do, the public pages set no cookies and send nothing to Meta, LinkedIn, Google or OpenAI.',
    pixel: 'If you accept ads, each of those pages also loads the OpenAI pixel from OpenAI Ireland Limited. It tells OpenAI which page you visit, which page you came from and when you send the contact form, along with your IP address, the time and technical details about your browser and device. It does not send your email or anything else you write to us. It sets the cookie __obref, kept for up to 365 days, and __oaiq_consent, which notes your yes and is kept for up to 30 days. If you came from one of our ads in ChatGPT, it can also set __oppref and __oppcref, kept for up to 30 days, and OpenAI can link the visit to that ad. It also notes your yes in your browser\'s storage, under names that begin with oaiq_. We use the pixel to measure our ads in ChatGPT. OpenAI and MR software I/S are each responsible for their own use of the data. OpenAI uses it under its own privacy policy and may transfer it to countries outside the EU, including the United States, under the European Commission\'s adequacy decisions or standard contractual clauses. The legal basis is your consent under Article 6(1)(a) of the General Data Protection Regulation.',
    shop: 'Our shop on shop.mrsoftware.dk uses the same pixel, but asks you separately: your answer here does not count there. If you accept in the shop, the pixel tells OpenAI which package you are looking at and when you click Bed om et tilbud. The two sites share the pixel\'s cookies, so a contact form sent here can be counted for the ad that brought you to the shop. You can change your answer to the shop at any time with Cookie-indstillinger at the bottom of its pages.',
    refusal: 'If you choose Only necessary, none of the tags load and nothing is sent to Meta, LinkedIn, Google or OpenAI. With Choose yourself you can accept statistics and ads separately. You can change your answer at any time with Cookie settings at the bottom of the home page. If you withdraw your consent, we remove the cookies and the stored details the tags set on this site and stop loading them.',
  },
  da: {
    consentText: 'Må vi bruge cookies fra Meta, LinkedIn, Google og OpenAI? Så kan vi se, hvordan siden bliver brugt, og hvilke af vores annoncer der virker, og vise annoncerne til dig dér. De fire virksomheder får at vide, hvilke sider du besøger, og når du kontakter os. Du kan altid ændre dit svar.',
    adsText: 'Meta, LinkedIn og Google Ads måler vores annoncer og viser dem til dig dér. OpenAI måler vores annoncer i ChatGPT.',
    point: 'Vi bruger Google Analytics til at se, hvordan siden bliver brugt, og annoncetags fra Meta, LinkedIn, Google og OpenAI til at måle og vise vores annoncer, men kun hvis du tillader det. Indtil da sætter de offentlige sider ingen cookies og sender ingenting til Meta, LinkedIn, Google eller OpenAI.',
    pixel: 'Hvis du accepterer annoncer, indlæser de sider også OpenAIs pixel fra OpenAI Ireland Limited. Den fortæller OpenAI, hvilken side du besøger, hvilken side du kom fra, og når du sender kontaktformularen, sammen med din IP-adresse, tidspunktet og tekniske oplysninger om din browser og enhed. Den sender ikke din e-mail eller andet, du skriver til os. Den sætter cookien __obref, der gemmes i op til 365 dage, og __oaiq_consent, der noterer dit ja og gemmes i op til 30 dage. Hvis du kom fra en af vores annoncer i ChatGPT, kan den også sætte __oppref og __oppcref, der gemmes i op til 30 dage, og OpenAI kan koble besøget med annoncen. Den noterer også dit ja i din browsers lager under navne, der begynder med oaiq_. Vi bruger pixlen til at måle vores annoncer i ChatGPT. OpenAI og MR software I/S er hver især ansvarlige for deres egen brug af oplysningerne. OpenAI bruger dem efter OpenAIs egen privatlivspolitik og kan overføre dem til lande uden for EU, herunder USA, efter EU-Kommissionens afgørelser om tilstrækkelighed eller standardkontraktbestemmelser. Retsgrundlaget er dit samtykke efter databeskyttelsesforordningens artikel 6, stk. 1, litra a.',
    shop: 'Vores shop på shop.mrsoftware.dk bruger den samme pixel, men spørger dig for sig: Dit svar her gælder ikke dér. Hvis du accepterer i shoppen, fortæller pixlen OpenAI, hvilken pakke du ser på, og når du klikker på Bed om et tilbud. De to websites deler pixlens cookies, så en kontaktformular, der bliver sendt her, kan tælle med for den annonce, der førte dig til shoppen. Du kan altid ændre dit svar til shoppen med Cookie-indstillinger nederst på dens sider.',
    refusal: 'Hvis du vælger Kun nødvendige, indlæses ingen af dem, og der sendes ingenting til Meta, LinkedIn, Google eller OpenAI. Med Vælg selv kan du acceptere statistik og annoncer hver for sig. Du kan ændre dit svar når som helst med Cookie-indstillinger nederst på forsiden. Hvis du trækker dit samtykke tilbage, fjerner vi de cookies og gemte oplysninger, de har sat på dette website, og stopper med at indlæse dem.',
  },
  sv: {
    consentText: 'Får vi använda cookies från Meta, LinkedIn, Google och OpenAI? Då kan vi se hur webbplatsen används och vilka av våra annonser som fungerar, och visa annonserna för dig där. De fyra företagen får veta vilka sidor du besöker och när du kontaktar oss. Du kan alltid ändra ditt svar.',
    adsText: 'Meta, LinkedIn och Google Ads mäter våra annonser och visar dem för dig där. OpenAI mäter våra annonser i ChatGPT.',
    point: 'Vi använder Google Analytics för att se hur webbplatsen används, och annonstaggar från Meta, LinkedIn, Google och OpenAI för att mäta och visa våra annonser, men bara om du tillåter det. Tills dess sätter de offentliga sidorna inga cookies och skickar ingenting till Meta, LinkedIn, Google eller OpenAI.',
    pixel: 'Om du accepterar annonser laddar dessa sidor också OpenAI:s pixel från OpenAI Ireland Limited. Den berättar för OpenAI vilken sida du besöker, vilken sida du kom från och när du skickar kontaktformuläret, tillsammans med din IP-adress, tiden och tekniska uppgifter om din webbläsare och enhet. Den skickar inte din e-post eller något annat du skriver till oss. Den sätter cookien __obref, som sparas i upp till 365 dagar, och __oaiq_consent, som noterar ditt ja och sparas i upp till 30 dagar. Om du kom från en av våra annonser i ChatGPT kan den också sätta __oppref och __oppcref, som sparas i upp till 30 dagar, och OpenAI kan koppla besöket till annonsen. Den noterar också ditt ja i webbläsarens lagring under namn som börjar med oaiq_. Vi använder pixeln för att mäta våra annonser i ChatGPT. OpenAI och MR software I/S ansvarar var för sig för sin egen användning av uppgifterna. OpenAI använder dem enligt sin egen integritetspolicy och kan föra över dem till länder utanför EU, inklusive USA, enligt Europeiska kommissionens beslut om adekvat skyddsnivå eller standardavtalsklausuler. Den rättsliga grunden är ditt samtycke enligt artikel 6.1 a i dataskyddsförordningen.',
    shop: 'Vår butik på shop.mrsoftware.dk använder samma pixel men frågar dig separat: ditt svar här gäller inte där. Om du accepterar i butiken berättar pixeln för OpenAI vilket paket du tittar på och när du klickar på Bed om et tilbud. De två webbplatserna delar pixelns cookies, så ett kontaktformulär som skickas här kan räknas för den annons som ledde dig till butiken. Du kan alltid ändra ditt svar till butiken med Cookie-indstillinger längst ned på dess sidor.',
    refusal: 'Om du väljer Endast nödvändiga laddas inga av taggarna och ingenting skickas till Meta, LinkedIn, Google eller OpenAI. Med Välj själv kan du acceptera statistik och annonser var för sig. Du kan ändra ditt svar när som helst med Cookieinställningar längst ned på startsidan. Om du återkallar ditt samtycke tar vi bort de cookies och sparade uppgifter som taggarna har satt på den här webbplatsen och slutar ladda dem.',
  },
  nb: {
    consentText: 'Kan vi bruke informasjonskapsler fra Meta, LinkedIn, Google og OpenAI? Da kan vi se hvordan nettstedet brukes, og hvilke av annonsene våre som virker, og vise annonsene til deg der. De fire selskapene får vite hvilke sider du besøker, og når du kontakter oss. Du kan alltid endre svaret ditt.',
    adsText: 'Meta, LinkedIn og Google Ads måler annonsene våre og viser dem til deg der. OpenAI måler annonsene våre i ChatGPT.',
    point: 'Vi bruker Google Analytics for å se hvordan nettstedet brukes, og annonsetagger fra Meta, LinkedIn, Google og OpenAI for å måle og vise annonsene våre, men bare hvis du tillater det. Inntil da setter de offentlige sidene ingen informasjonskapsler og sender ingenting til Meta, LinkedIn, Google eller OpenAI.',
    pixel: 'Hvis du godtar annonser, laster disse sidene også OpenAIs piksel fra OpenAI Ireland Limited. Den forteller OpenAI hvilken side du besøker, hvilken side du kom fra, og når du sender kontaktskjemaet, sammen med IP-adressen din, tidspunktet og tekniske opplysninger om nettleseren og enheten din. Den sender ikke e-posten din eller noe annet du skriver til oss. Den setter informasjonskapselen __obref, som lagres i opptil 365 dager, og __oaiq_consent, som noterer ditt ja og lagres i opptil 30 dager. Hvis du kom fra en av annonsene våre i ChatGPT, kan den også sette __oppref og __oppcref, som lagres i opptil 30 dager, og OpenAI kan knytte besøket til annonsen. Den noterer også ditt ja i nettleserens lager under navn som begynner med oaiq_. Vi bruker pikselen til å måle annonsene våre i ChatGPT. OpenAI og MR software I/S er hver for seg ansvarlige for sin egen bruk av opplysningene. OpenAI bruker dem etter sin egen personvernerklæring og kan overføre dem til land utenfor EU, inkludert USA, etter EU-kommisjonens beslutninger om tilstrekkelig beskyttelsesnivå eller standard personvernbestemmelser. Rettsgrunnlaget er ditt samtykke etter personvernforordningens artikkel 6 nr. 1 bokstav a.',
    shop: 'Butikken vår på shop.mrsoftware.dk bruker den samme pikselen, men spør deg for seg: Svaret ditt her gjelder ikke der. Hvis du godtar i butikken, forteller pikselen OpenAI hvilken pakke du ser på, og når du klikker på Bed om et tilbud. De to nettstedene deler pikselens informasjonskapsler, så et kontaktskjema som sendes her, kan telle med for annonsen som førte deg til butikken. Du kan alltid endre svaret ditt til butikken med Cookie-indstillinger nederst på sidene der.',
    refusal: 'Hvis du velger Bare nødvendige, lastes ingen av taggene, og ingenting sendes til Meta, LinkedIn, Google eller OpenAI. Med Velg selv kan du godta statistikk og annonser hver for seg. Du kan endre svaret når som helst med Innstillinger for informasjonskapsler nederst på forsiden. Hvis du trekker tilbake samtykket, fjerner vi informasjonskapslene og de lagrede opplysningene taggene har satt på dette nettstedet, og slutter å laste dem.',
  },
  de: {
    consentText: 'Dürfen wir Cookies von Meta, LinkedIn, Google und OpenAI verwenden? So sehen wir, wie die Website genutzt wird und welche unserer Anzeigen wirken, und können Ihnen die Anzeigen dort zeigen. Die vier Unternehmen erfahren, welche Seiten Sie besuchen und wann Sie uns kontaktieren. Sie können Ihre Antwort jederzeit ändern.',
    adsText: 'Meta, LinkedIn und Google Ads messen unsere Anzeigen und zeigen sie Ihnen dort. OpenAI misst unsere Anzeigen in ChatGPT.',
    point: 'Wir verwenden Google Analytics, um zu sehen, wie die Website genutzt wird, und Anzeigen-Tags von Meta, LinkedIn, Google und OpenAI, um unsere Anzeigen zu messen und zu zeigen, aber nur, wenn Sie das zulassen. Bis dahin setzen die öffentlichen Seiten keine Cookies und senden nichts an Meta, LinkedIn, Google oder OpenAI.',
    pixel: 'Wenn Sie Anzeigen akzeptieren, laden diese Seiten auch das OpenAI-Pixel von OpenAI Ireland Limited. Es teilt OpenAI mit, welche Seite Sie besuchen, von welcher Seite Sie kamen und wann Sie das Kontaktformular senden, zusammen mit Ihrer IP-Adresse, der Uhrzeit und technischen Angaben zu Browser und Gerät. Es sendet weder Ihre E-Mail noch etwas anderes, das Sie uns schreiben. Es setzt das Cookie __obref, gespeichert bis zu 365 Tage, und __oaiq_consent, das Ihr Ja festhält und bis zu 30 Tage gespeichert wird. Wenn Sie von einer unserer Anzeigen in ChatGPT kamen, kann es außerdem __oppref und __oppcref setzen, gespeichert bis zu 30 Tage, und OpenAI kann den Besuch mit der Anzeige verknüpfen. Es hält Ihr Ja außerdem im Speicher Ihres Browsers fest, unter Namen, die mit oaiq_ beginnen. Wir verwenden das Pixel, um unsere Anzeigen in ChatGPT zu messen. OpenAI und MR software I/S sind jeweils für die eigene Nutzung der Daten verantwortlich. OpenAI nutzt sie nach der eigenen Datenschutzrichtlinie und kann sie in Länder außerhalb der EU übermitteln, einschließlich der USA, nach Angemessenheitsbeschlüssen oder Standardvertragsklauseln der Europäischen Kommission. Rechtsgrundlage ist Ihre Einwilligung nach Artikel 6 Absatz 1 Buchstabe a der Datenschutz-Grundverordnung.',
    shop: 'Unser Shop auf shop.mrsoftware.dk verwendet dasselbe Pixel, fragt Sie aber gesondert: Ihre Antwort hier gilt dort nicht. Wenn Sie im Shop akzeptieren, teilt das Pixel OpenAI mit, welches Paket Sie ansehen und wann Sie auf Bed om et tilbud klicken. Die beiden Websites teilen sich die Cookies des Pixels, sodass ein hier gesendetes Kontaktformular für die Anzeige zählen kann, die Sie in den Shop geführt hat. Sie können Ihre Antwort für den Shop jederzeit über Cookie-indstillinger am Fuß seiner Seiten ändern.',
    refusal: 'Wenn Sie Nur notwendige wählen, wird keines der Tags geladen und nichts an Meta, LinkedIn, Google oder OpenAI gesendet. Mit Selbst auswählen können Sie Statistik und Anzeigen getrennt akzeptieren. Sie können Ihre Antwort jederzeit über Cookie-Einstellungen am Fuß der Startseite ändern. Wenn Sie Ihre Einwilligung widerrufen, entfernen wir die Cookies und gespeicherten Angaben, die die Tags auf dieser Website gesetzt haben, und laden sie nicht mehr.',
  },
  fi: {
    consentText: 'Saammeko käyttää Metan, LinkedInin, Googlen ja OpenAI:n evästeitä? Niiden avulla näemme, miten sivustoa käytetään ja mitkä mainoksistamme toimivat, ja voimme näyttää mainoksia sinulle siellä. Nämä neljä yritystä saavat tietää, millä sivuilla käyt ja milloin otat meihin yhteyttä. Voit muuttaa vastaustasi milloin tahansa.',
    adsText: 'Meta, LinkedIn ja Google Ads mittaavat mainoksiamme ja näyttävät niitä sinulle siellä. OpenAI mittaa mainoksiamme ChatGPT:ssä.',
    point: 'Käytämme Google Analyticsia nähdäksemme, miten sivustoa käytetään, sekä Metan, LinkedInin, Googlen ja OpenAI:n mainostunnisteita mainostemme mittaamiseen ja näyttämiseen, mutta vain jos sallit sen. Siihen asti julkiset sivut eivät aseta evästeitä eivätkä lähetä mitään Metalle, LinkedInille, Googlelle tai OpenAI:lle.',
    pixel: 'Jos hyväksyt mainokset, nämä sivut lataavat myös OpenAI:n pikselin, jonka tarjoaa OpenAI Ireland Limited. Se kertoo OpenAI:lle, millä sivulla käyt, miltä sivulta tulit ja milloin lähetät yhteydenottolomakkeen, sekä IP-osoitteesi, ajan ja teknisiä tietoja selaimestasi ja laitteestasi. Se ei lähetä sähköpostiasi eikä mitään muuta, mitä kirjoitat meille. Se asettaa evästeen __obref, jota säilytetään enintään 365 päivää, ja evästeen __oaiq_consent, johon merkitään suostumuksesi ja jota säilytetään enintään 30 päivää. Jos tulit jostakin ChatGPT-mainoksestamme, se voi myös asettaa evästeet __oppref ja __oppcref, joita säilytetään enintään 30 päivää, ja OpenAI voi yhdistää käynnin mainokseen. Se merkitsee suostumuksesi myös selaimesi tallennustilaan nimillä, joiden alussa on oaiq_. Käytämme pikseliä ChatGPT-mainostemme mittaamiseen. OpenAI ja MR software I/S vastaavat kukin tietojen omasta käytöstään. OpenAI käyttää niitä oman tietosuojakäytäntönsä mukaisesti ja voi siirtää niitä EU:n ulkopuolisiin maihin, myös Yhdysvaltoihin, Euroopan komission tietosuojan riittävyyttä koskevien päätösten tai vakiosopimuslausekkeiden mukaisesti. Oikeusperuste on suostumuksesi yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohdan nojalla.',
    shop: 'Kauppamme osoitteessa shop.mrsoftware.dk käyttää samaa pikseliä mutta kysyy sinulta erikseen: täällä antamasi vastaus ei koske kauppaa. Jos hyväksyt kaupassa, pikseli kertoo OpenAI:lle, mitä pakettia katsot ja milloin napsautat Bed om et tilbud. Sivustot käyttävät yhteisiä pikselin evästeitä, joten täältä lähetetty yhteydenottolomake voidaan laskea sen mainoksen hyväksi, joka toi sinut kauppaan. Voit muuttaa kaupalle antamaasi vastausta milloin tahansa kohdasta Cookie-indstillinger kaupan sivujen alalaidassa.',
    refusal: 'Jos valitset Vain välttämättömät, mitään tunnisteita ei ladata eikä mitään lähetetä Metalle, LinkedInille, Googlelle tai OpenAI:lle. Valitse itse -kohdassa voit hyväksyä tilastot ja mainokset erikseen. Voit muuttaa vastaustasi milloin tahansa Evästeasetukset-kohdasta etusivun alalaidassa. Jos peruutat suostumuksesi, poistamme evästeet ja tallennetut tiedot, jotka tunnisteet asettivat tälle sivustolle, ja lopetamme niiden lataamisen.',
  },
  nl: {
    consentText: 'Mogen we cookies van Meta, LinkedIn, Google en OpenAI gebruiken? Dan zien we hoe de site wordt gebruikt en welke van onze advertenties werken, en kunnen we de advertenties daar aan je tonen. De vier bedrijven krijgen te horen welke pagina’s je bezoekt en wanneer je contact met ons opneemt. Je kunt je antwoord altijd wijzigen.',
    adsText: 'Meta, LinkedIn en Google Ads meten onze advertenties en tonen ze daar aan je. OpenAI meet onze advertenties in ChatGPT.',
    point: 'We gebruiken Google Analytics om te zien hoe de site wordt gebruikt, en advertentietags van Meta, LinkedIn, Google en OpenAI om onze advertenties te meten en te tonen, maar alleen als je dat toestaat. Tot die tijd plaatsen de openbare pagina’s geen cookies en sturen ze niets naar Meta, LinkedIn, Google of OpenAI.',
    pixel: 'Als je advertenties accepteert, laden deze pagina’s ook de OpenAI-pixel van OpenAI Ireland Limited. Die vertelt OpenAI welke pagina je bezoekt, van welke pagina je kwam en wanneer je het contactformulier verstuurt, samen met je IP-adres, het tijdstip en technische gegevens over je browser en apparaat. Hij stuurt je e-mail niet en ook niets anders dat je ons schrijft. Hij plaatst de cookie __obref, bewaard tot 365 dagen, en __oaiq_consent, die je ja noteert en tot 30 dagen wordt bewaard. Als je van een van onze advertenties in ChatGPT kwam, kan hij ook __oppref en __oppcref plaatsen, bewaard tot 30 dagen, en kan OpenAI het bezoek aan die advertentie koppelen. Hij noteert je ja ook in de opslag van je browser, onder namen die met oaiq_ beginnen. We gebruiken de pixel om onze advertenties in ChatGPT te meten. OpenAI en MR software I/S zijn elk verantwoordelijk voor hun eigen gebruik van de gegevens. OpenAI gebruikt ze volgens het eigen privacybeleid en kan ze doorgeven aan landen buiten de EU, waaronder de Verenigde Staten, op grond van adequaatheidsbesluiten of standaardcontractbepalingen van de Europese Commissie. De rechtsgrond is jouw toestemming op grond van artikel 6, lid 1, onder a, van de Algemene Verordening Gegevensbescherming.',
    shop: 'Onze shop op shop.mrsoftware.dk gebruikt dezelfde pixel, maar vraagt het je apart: je antwoord hier geldt daar niet. Als je in de shop accepteert, vertelt de pixel OpenAI welk pakket je bekijkt en wanneer je op Bed om et tilbud klikt. De twee sites delen de cookies van de pixel, zodat een contactformulier dat hier wordt verstuurd, kan meetellen voor de advertentie die je naar de shop bracht. Je kunt je antwoord aan de shop altijd wijzigen via Cookie-indstillinger onderaan de pagina’s.',
    refusal: 'Als je Alleen noodzakelijke kiest, wordt geen van de tags geladen en wordt niets naar Meta, LinkedIn, Google of OpenAI gestuurd. Met Zelf kiezen kun je statistieken en advertenties apart accepteren. Je kunt je antwoord altijd wijzigen via Cookie-instellingen onderaan de startpagina. Als je je toestemming intrekt, verwijderen we de cookies en de opgeslagen gegevens die de tags op deze site hebben geplaatst en stoppen we met het laden ervan.',
  },
};

export const shipmentExample = {
  da: {
    em: "til sidste kasse.",
    sector: "Software til handel og logistik",
    previous: "Forrige billede",
    next: "Næste billede",
    close: "Luk",
    demo: "Eksempel",
    ordered: "Bestilt",
    received: "Modtaget",
    missing: "Mangler",
    done: "Alle 24 kasser er fremme",
    count: "Prøv optællingen",
    more: "En kasse mere",
    less: "En kasse mindre",
    choose: "Hvilken opgave vil I løse?",
    scenes: [
      "Varerne pakkes",
      "Klar til afgang",
      "Under transport",
      "Varen er fremme"
    ],
    objects: [
      "Spændet",
      "Kaffekasserne",
      "Scanneren",
      "Lasterampen",
      "Containeren",
      "Næste forsendelse",
      "Kassen",
      "Den røde strop"
    ],
    notes: [
      "Lageret har plukket 24 kasser kaffe på plads B-04. Stroppen holder dem samlet.",
      "Indkøberen valgte tilbud A. Med fragten regnet med er avancen 18 %.",
      "Varenummeret stemmer med pluklisten. Alle 24 kasser er klar.",
      "Chaufføren har hentet pallen ved port 3. Fragtbrevet ligger på ordren.",
      "På terminalen er ordren delt i to leveringer. Kunden og speditøren kan følge begge.",
      "Første bil kører med 16 kasser. De sidste 8 følger efter.",
      "Butikken tæller kasserne. Hovedkontoret kan følge op, hvis der mangler noget.",
      "Butikken har modtaget de første 16 kasser. De sidste 8 er på vej."
    ],
    choices: [
      "Tilbud A",
      "Tilbud B",
      "Før pluk",
      "Efter pluk",
      "Første bil",
      "Næste bil"
    ],
    stats: [
      "Køb / fragt / salg pr. kasse (DKK)",
      "Avance",
      "Plads",
      "På lager",
      "Kasser",
      "Første levering"
    ]
  },
  en: {
    em: "to the last box.",
    sector: "Software for trade and logistics",
    previous: "Previous image",
    next: "Next image",
    close: "Close",
    demo: "Example",
    ordered: "Ordered",
    received: "Received",
    missing: "Missing",
    done: "All 24 boxes have arrived",
    count: "Try counting",
    more: "One more box",
    less: "One fewer box",
    choose: "What do you need to do?",
    scenes: [
      "Packing the goods",
      "Ready to ship",
      "In transit",
      "Delivery received"
    ],
    objects: [
      "Buckle",
      "Coffee boxes",
      "Scanner",
      "Loading dock",
      "Container",
      "Next shipment",
      "Box",
      "Red strap"
    ],
    notes: [
      "The warehouse picked 24 boxes of coffee from B-04. The strap holds them together.",
      "The buyer chose offer A. Including freight, the margin is 18%.",
      "The item number matches the picking list. All 24 boxes are ready.",
      "The driver picked up the pallet at bay 3. The waybill is on the order.",
      "The terminal split the order in two. The customer and forwarder can track both deliveries.",
      "The first truck carries 16 boxes. The remaining 8 follow separately.",
      "The store counts the boxes. Head office can follow up on any shortfall.",
      "The store received the first 16 boxes. The last 8 are on their way."
    ],
    choices: [
      "Offer A",
      "Offer B",
      "Before picking",
      "After picking",
      "First truck",
      "Next truck"
    ],
    stats: [
      "Cost / freight / sale per box (DKK)",
      "Margin",
      "Location",
      "In stock",
      "Boxes",
      "First delivery"
    ]
  },
  sv: {
    em: "till sista låda.",
    sector: "Programvara för handel och logistik",
    previous: "Föregående bild",
    next: "Nästa bild",
    close: "Stäng",
    demo: "Exempel",
    ordered: "Beställt",
    received: "Mottaget",
    missing: "Saknas",
    done: "Alla 24 lådor har kommit fram",
    count: "Prova att räkna",
    more: "En låda till",
    less: "En låda mindre",
    choose: "Vad vill ni göra?",
    scenes: [
      "Varorna packas",
      "Klart för avfärd",
      "Under transport",
      "Varan är framme"
    ],
    objects: [
      "Spännet",
      "Kaffelådorna",
      "Skannern",
      "Lastkajen",
      "Containern",
      "Nästa sändning",
      "Lådan",
      "Det röda bandet"
    ],
    notes: [
      "Lagret har plockat 24 lådor kaffe på plats B-04. Bandet håller ihop dem.",
      "Inköparen valde offert A. Med frakt blir marginalen 18 %.",
      "Artikelnumret stämmer med plocklistan. Alla 24 lådor är klara.",
      "Chauffören har hämtat pallen vid port 3. Fraktsedeln finns på ordern.",
      "På terminalen har ordern delats upp i två leveranser. Kunden och speditören kan följa båda.",
      "Den första bilen kör med 16 lådor. De sista 8 kommer senare.",
      "Butiken räknar lådorna. Huvudkontoret kan följa upp om något saknas.",
      "Butiken har fått de första 16 lådorna. De sista 8 är på väg."
    ],
    choices: [
      "Offert A",
      "Offert B",
      "Före plock",
      "Efter plock",
      "Första bilen",
      "Nästa bil"
    ],
    stats: [
      "Inköp / frakt / försäljning per låda (DKK)",
      "Marginal",
      "Plats",
      "I lager",
      "Lådor",
      "Första leverans"
    ]
  },
  nb: {
    em: "til siste kasse.",
    sector: "Programvare for handel og logistikk",
    previous: "Forrige bilde",
    next: "Neste bilde",
    close: "Lukk",
    demo: "Eksempel",
    ordered: "Bestilt",
    received: "Mottatt",
    missing: "Mangler",
    done: "Alle 24 kassene er fremme",
    count: "Prøv å telle",
    more: "Én kasse til",
    less: "Én kasse mindre",
    choose: "Hva vil dere gjøre?",
    scenes: [
      "Varene pakkes",
      "Klar til avgang",
      "Under transport",
      "Varen er fremme"
    ],
    objects: [
      "Spennen",
      "Kaffekassene",
      "Skanneren",
      "Lasterampen",
      "Containeren",
      "Neste sending",
      "Kassen",
      "Den røde stroppen"
    ],
    notes: [
      "Lageret har plukket 24 kasser kaffe på plass B-04. Stroppen holder dem sammen.",
      "Innkjøperen valgte tilbud A. Med frakt er marginen 18 %.",
      "Varenummeret stemmer med plukklisten. Alle 24 kassene er klare.",
      "Sjåføren har hentet pallen ved port 3. Fraktbrevet ligger på ordren.",
      "På terminalen er ordren delt i to leveranser. Kunden og speditøren kan følge begge.",
      "Første bil har 16 kasser. De siste 8 kommer senere.",
      "Butikken teller kassene. Hovedkontoret kan følge opp dersom noe mangler.",
      "Butikken har mottatt de første 16 kassene. De siste 8 er på vei."
    ],
    choices: [
      "Tilbud A",
      "Tilbud B",
      "Før plukk",
      "Etter plukk",
      "Første bil",
      "Neste bil"
    ],
    stats: [
      "Innkjøp / frakt / salg per kasse (DKK)",
      "Margin",
      "Plass",
      "På lager",
      "Kasser",
      "Første levering"
    ]
  },
  de: {
    em: "bis zum letzten Karton.",
    sector: "Software für Handel und Logistik",
    previous: "Vorheriges Bild",
    next: "Nächstes Bild",
    close: "Schließen",
    demo: "Beispiel",
    ordered: "Bestellt",
    received: "Erhalten",
    missing: "Fehlend",
    done: "Alle 24 Kartons sind da",
    count: "Zählen testen",
    more: "Ein Karton mehr",
    less: "Ein Karton weniger",
    choose: "Was möchten Sie erledigen?",
    scenes: [
      "Packen der Ware",
      "Versandbereit",
      "Unterwegs",
      "Ware eingetroffen"
    ],
    objects: [
      "Schnalle",
      "Kaffeekartons",
      "Scanner",
      "Laderampe",
      "Container",
      "Nächste Sendung",
      "Karton",
      "Roter Gurt"
    ],
    notes: [
      "Das Lager hat 24 Kartons Kaffee aus Fach B-04 geholt. Der Gurt hält sie zusammen.",
      "Der Einkauf hat Angebot A gewählt. Die Marge inklusive Fracht beträgt 18 %.",
      "Die Artikelnummer stimmt mit der Pickliste überein. Alle 24 Kartons sind bereit.",
      "Der Fahrer hat die Palette an Tor 3 abgeholt. Der Frachtbrief liegt beim Auftrag.",
      "Am Terminal wurde der Auftrag auf zwei Lieferungen aufgeteilt. Kunde und Spediteur können beide verfolgen.",
      "Der erste Lkw bringt 16 Kartons. Die letzten 8 folgen später.",
      "Die Filiale zählt die Kartons. Die Zentrale kann fehlende Ware nachverfolgen.",
      "Die ersten 16 Kartons sind eingetroffen. Die letzten 8 sind unterwegs."
    ],
    choices: [
      "Angebot A",
      "Angebot B",
      "Vor Entnahme",
      "Nach Entnahme",
      "Erster Lkw",
      "Zweiter Lkw"
    ],
    stats: [
      "Einkauf / Fracht / Verkauf je Karton (DKK)",
      "Marge",
      "Lagerplatz",
      "Bestand",
      "Kartons",
      "Erste Lieferung"
    ]
  },
  fi: {
    em: "viimeiseen laatikkoon.",
    sector: "Ohjelmistoja kauppaan ja logistiikkaan",
    previous: "Edellinen kuva",
    next: "Seuraava kuva",
    close: "Sulje",
    demo: "Esimerkki",
    ordered: "Tilattu",
    received: "Vastaanotettu",
    missing: "Puuttuu",
    done: "Kaikki 24 laatikkoa ovat perillä",
    count: "Kokeile laskentaa",
    more: "Yksi laatikko lisää",
    less: "Yksi laatikko vähemmän",
    choose: "Mitä haluatte tehdä?",
    scenes: [
      "Tavarat pakataan",
      "Valmiina lähtöön",
      "Matkalla",
      "Tavara on perillä"
    ],
    objects: [
      "Solki",
      "Kahvilaatikot",
      "Lukija",
      "Lastauslaituri",
      "Kontti",
      "Seuraava lähetys",
      "Laatikko",
      "Punainen hihna"
    ],
    notes: [
      "Varasto on kerännyt 24 laatikkoa kahvia paikalta B-04. Hihna pitää ne yhdessä.",
      "Ostaja valitsi tarjouksen A. Kate on 18 % rahti mukaan lukien.",
      "Tuotenumero vastaa keräilylistaa. Kaikki 24 laatikkoa ovat valmiina.",
      "Kuljettaja nouti lavan portilta 3. Rahtikirja on tilauksella.",
      "Terminaalissa tilaus jaettiin kahteen toimitukseen. Asiakas ja huolitsija voivat seurata molempia.",
      "Ensimmäinen auto kuljettaa 16 laatikkoa. Loput 8 tulevat myöhemmin.",
      "Myymälä laskee laatikot. Pääkonttori voi selvittää mahdolliset puutteet.",
      "Myymälä sai ensimmäiset 16 laatikkoa. Loput 8 ovat matkalla."
    ],
    choices: [
      "Tarjous A",
      "Tarjous B",
      "Ennen keräilyä",
      "Keräilyn jälkeen",
      "Ensimmäinen auto",
      "Toinen auto"
    ],
    stats: [
      "Osto / rahti / myynti per laatikko (DKK)",
      "Kate",
      "Paikka",
      "Varastossa",
      "Laatikot",
      "Ensimmäinen toimitus"
    ]
  },
  nl: {
    em: "tot de laatste doos.",
    sector: "Software voor handel en logistiek",
    previous: "Vorige afbeelding",
    next: "Volgende afbeelding",
    close: "Sluiten",
    demo: "Voorbeeld",
    ordered: "Besteld",
    received: "Ontvangen",
    missing: "Ontbrekend",
    done: "Alle 24 dozen zijn binnen",
    count: "Probeer te tellen",
    more: "Eén doos meer",
    less: "Eén doos minder",
    choose: "Wat wilt u doen?",
    scenes: [
      "De goederen inpakken",
      "Klaar voor vertrek",
      "Onderweg",
      "Goederen ontvangen"
    ],
    objects: [
      "Gesp",
      "Dozen koffie",
      "Scanner",
      "Laadperron",
      "Container",
      "Volgende zending",
      "Doos",
      "Rode band"
    ],
    notes: [
      "Het magazijn heeft 24 dozen koffie gepakt op locatie B-04. De band houdt ze bij elkaar.",
      "De inkoper koos offerte A. Inclusief vracht is de marge 18%.",
      "Het artikelnummer komt overeen met de picklijst. Alle 24 dozen staan klaar.",
      "De chauffeur heeft de pallet bij poort 3 opgehaald. De vrachtbrief staat bij de order.",
      "Op de terminal is de order in twee leveringen gesplitst. De klant en expediteur kunnen beide volgen.",
      "De eerste wagen vervoert 16 dozen. De laatste 8 volgen later.",
      "De winkel telt de dozen. Het hoofdkantoor kan ontbrekende goederen opvolgen.",
      "De winkel heeft de eerste 16 dozen ontvangen. De laatste 8 zijn onderweg."
    ],
    choices: [
      "Offerte A",
      "Offerte B",
      "Voor het picken",
      "Na het picken",
      "Eerste wagen",
      "Tweede wagen"
    ],
    stats: [
      "Inkoop / vracht / verkoop per doos (DKK)",
      "Marge",
      "Locatie",
      "Voorraad",
      "Dozen",
      "Eerste levering"
    ]
  }
};
