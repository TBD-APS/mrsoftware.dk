import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  agentProductIds, breadcrumbs, escapeMarkdown, escapeText, organizationId, origin, page, productNames, publicHomeFile,
  completeAzureHomepageContent, whatsappButton, whatsappLink, whatsappNumber,
} from './azure-minimum-pages.mjs';
import { copy } from './azure-site-copy.mjs';

import { localeHome, localeNames, publicLocales } from './azure-locales.mjs';

// One page per product and language: what it is, who it is for, what it does, how to start and what it costs.
// Every statement was checked against the product's own code on 24 December 2026. State only what works for a
// customer today, and never name a customer.
// The summary and the price come from the homepage content, so a text published in the CMS reaches these pages too.
const labels = {
  en: {
    what: 'What is', who: 'Who is it for?', features: 'What can it do?', start: 'How do you get started?',
    price: 'What does it cost?', others: 'Other products', cta: 'Ask about', home: 'Home',
    message: name => `Hi, I have a question about ${name}.`,
  },
  da: {
    what: 'Hvad er', who: 'Hvem er det til?', features: 'Hvad kan det?', start: 'Hvordan kommer I i gang?',
    price: 'Hvad koster det?', others: 'Andre produkter', cta: 'Spørg om', home: 'Forside',
    message: name => `Hej, jeg har et spørgsmål om ${name}.`,
  },
  sv: {
    what: 'Vad är', who: 'Vem är det till för?', features: 'Vad kan det göra?', start: 'Hur kommer ni igång?',
    price: 'Vad kostar det?', others: 'Andra produkter', cta: 'Fråga om', home: 'Startsida',
    message: name => `Hej, jag har en fråga om ${name}.`,
  },
  nb: {
    what: 'Hva er', who: 'Hvem er det for?', features: 'Hva kan det gjøre?', start: 'Hvordan kommer dere i gang?',
    price: 'Hva koster det?', others: 'Andre produkter', cta: 'Spør om', home: 'Forside',
    message: name => `Hei, jeg har et spørsmål om ${name}.`,
  },
  de: {
    what: 'Was ist', who: 'Für wen ist es?', features: 'Was kann es?', start: 'Wie starten Sie?',
    price: 'Was kostet es?', others: 'Andere Produkte', cta: 'Fragen zu', home: 'Startseite',
    message: name => `Guten Tag, ich habe eine Frage zu ${name}.`,
  },
  fi: {
    what: 'Mikä on', who: 'Kenelle se on?', features: 'Mitä se osaa?', start: 'Miten pääsette alkuun?',
    price: 'Mitä se maksaa?', others: 'Muut tuotteet', cta: 'Kysy tuotteesta', home: 'Etusivu',
    message: name => `Hei, minulla on kysymys tuotteesta ${name}.`,
  },
  nl: {
    what: 'Wat is', who: 'Voor wie is het?', features: 'Wat kan het?', start: 'Hoe begin je?',
    price: 'Wat kost het?', others: 'Andere producten', cta: 'Vraag naar', home: 'Home',
    message: name => `Hallo, ik heb een vraag over ${name}.`,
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
    sv: {
      tagline: 'leverantörsofferter, marginaler och orderutkast',
      description: 'Tradey samlar leverantörsofferter, underlag, marginalberäkningar och orderutkast för handelsteam. En person fattar varje beslut.',
      what: 'Tradey är en arbetsyta på webben för team som köper och säljer varor. Den håller leverantörsofferter, dokumenten bakom dem, produkter, leverantörer och marginalberäkningar tillsammans. Tradey förbereder arbetet, och en person fattar beslutet.',
      who: 'Handelsteam som samlar offerter från flera leverantörer och behöver jämföra villkor och marginaler innan de köper. Idén kommer från livsmedelshandel, där mycket av arbetet sker i meddelanden och kalkylblad.',
      features: [
        ['Leverantörsofferter', 'Skapa ett offertutkast, klistra in leverantörens originaltext och kontrollera varje fält mot den. Historiken sparas.'],
        ['Dokument', 'Ladda upp text-, PDF-, JPEG- eller PNG-filer, rätta fälten och godkänn dem till ett offertutkast.'],
        ['Marginaler', 'Lägg kostnader på en offert och se marginalen innan ni beslutar.'],
        ['Produkter och leverantörer', 'Håll en katalog över produkter och leverantörer, med versioner av varje produktprofil.'],
        ['Orderutkast', 'Samla köpare, leverantör, produkt och villkor i ett utkast.'],
        ['Kontakter och roller', 'Importera kontakter från en .vcf-fil och hantera avdelningar, personer och roller.'],
      ],
      start: 'Skriv till oss om hur ni samlar offerter i dag. Vi kommer överens om det första arbetsflödet med er, sätter upp er arbetsyta och ger era medarbetare åtkomst. Tradey körs i webbläsaren.',
    },
    nb: {
      tagline: 'leverandørtilbud, marginer og ordreutkast',
      description: 'Tradey samler leverandørtilbud, underlag, marginberegninger og ordreutkast for handelsteam. En person tar hver beslutning.',
      what: 'Tradey er et arbeidsområde på nettet for team som kjøper og selger varer. Det holder leverandørtilbud, dokumentene bak dem, produkter, leverandører og marginberegninger sammen. Tradey forbereder arbeidet, og en person tar beslutningen.',
      who: 'Handelsteam som henter tilbud fra flere leverandører og må sammenligne vilkår og marginer før de kjøper. Ideen kommer fra matvarehandel, der mye av arbeidet skjer i meldinger og regneark.',
      features: [
        ['Leverandørtilbud', 'Opprett et tilbudsutkast, lim inn leverandørens originaltekst og kontroller hvert felt mot den. Historikken blir lagret.'],
        ['Dokumenter', 'Last opp tekst-, PDF-, JPEG- eller PNG-filer, rett feltene og godkjenn dem til et tilbudsutkast.'],
        ['Marginer', 'Legg kostnader på et tilbud, og se marginen før dere bestemmer dere.'],
        ['Produkter og leverandører', 'Hold en katalog over produkter og leverandører, med versjoner av hver produktprofil.'],
        ['Ordreutkast', 'Samle kjøper, leverandør, produkt og vilkår i et utkast.'],
        ['Kontakter og roller', 'Importer kontakter fra en .vcf-fil, og styr avdelinger, personer og roller.'],
      ],
      start: 'Skriv til oss om hvordan dere samler tilbud i dag. Vi avtaler den første arbeidsflyten med dere, setter opp arbeidsområdet deres og gir medarbeiderne tilgang. Tradey kjører i nettleseren.',
    },
    de: {
      tagline: 'Lieferantenangebote, Margen und Auftragsentwürfe',
      description: 'Tradey bündelt Lieferantenangebote, Belege, Margenberechnungen und Auftragsentwürfe für Handelsteams. Eine Person trifft jede Entscheidung.',
      what: 'Tradey ist ein Arbeitsbereich im Web für Teams, die Waren kaufen und verkaufen. Er hält Lieferantenangebote, die zugehörigen Dokumente, Produkte, Lieferanten und Margenberechnungen zusammen. Tradey bereitet die Arbeit vor, und eine Person trifft die Entscheidung.',
      who: 'Handelsteams, die Angebote von mehreren Lieferanten sammeln und Konditionen und Margen vergleichen müssen, bevor sie kaufen. Die Idee kommt aus dem Lebensmittelhandel, wo viel Arbeit in Nachrichten und Tabellen stattfindet.',
      features: [
        ['Lieferantenangebote', 'Einen Angebotsentwurf anlegen, den Originaltext des Lieferanten einfügen und jedes Feld dagegen prüfen. Die Historie bleibt erhalten.'],
        ['Dokumente', 'Text-, PDF-, JPEG- oder PNG-Dateien hochladen, die Felder korrigieren und sie in einen Angebotsentwurf übernehmen.'],
        ['Margen', 'Kosten zu einem Angebot hinzufügen und die Marge sehen, bevor Sie entscheiden.'],
        ['Produkte und Lieferanten', 'Einen Katalog von Produkten und Lieferanten führen, mit Versionen jedes Produktprofils.'],
        ['Auftragsentwürfe', 'Käufer, Lieferant, Produkt und Konditionen in einem Entwurf zusammenführen.'],
        ['Kontakte und Rollen', 'Kontakte aus einer .vcf-Datei importieren und Niederlassungen, Personen und Rollen verwalten.'],
      ],
      start: 'Schreiben Sie uns, wie Sie Angebote heute sammeln. Wir vereinbaren den ersten Ablauf mit Ihnen, richten Ihren Arbeitsbereich ein und geben Ihren Mitarbeitenden Zugang. Tradey läuft im Browser.',
    },
    fi: {
      tagline: 'toimittajien tarjoukset, katteet ja tilausluonnokset',
      description: 'Tradey kokoaa toimittajien tarjoukset, lähdeasiakirjat, katelaskelmat ja tilausluonnokset kauppatiimeille. Henkilö tekee jokaisen päätöksen.',
      what: 'Tradey on verkossa toimiva työtila tiimeille, jotka ostavat ja myyvät tavaroita. Se pitää toimittajien tarjoukset, niiden tausta-asiakirjat, tuotteet, toimittajat ja katelaskelmat yhdessä. Tradey valmistelee työn, ja henkilö tekee päätöksen.',
      who: 'Kauppatiimit, jotka keräävät tarjouksia useilta toimittajilta ja joiden on verrattava ehtoja ja katteita ennen ostoa. Ajatus tulee elintarvikekaupasta, jossa suuri osa työstä tapahtuu viesteissä ja taulukoissa.',
      features: [
        ['Toimittajien tarjoukset', 'Luo tarjousluonnos, liitä toimittajan alkuperäinen teksti ja tarkista jokainen kenttä sitä vasten. Historia säilyy.'],
        ['Asiakirjat', 'Lataa teksti-, PDF-, JPEG- tai PNG-tiedostoja, korjaa kentät ja hyväksy ne tarjousluonnokseen.'],
        ['Katteet', 'Lisää kustannukset tarjoukseen ja näe kate ennen päätöstä.'],
        ['Tuotteet ja toimittajat', 'Pidä tuoteluetteloa ja toimittajaluetteloa, ja kunkin tuoteprofiilin versioita.'],
        ['Tilausluonnokset', 'Kokoa ostaja, toimittaja, tuote ja ehdot luonnokseen.'],
        ['Yhteystiedot ja roolit', 'Tuo yhteystiedot .vcf-tiedostosta ja hallitse toimipisteitä, henkilöitä ja rooleja.'],
      ],
      start: 'Kirjoita meille, miten keräätte tarjouksia tänään. Sovitaan ensimmäinen työnkulku, perustetaan työtilanne ja annetaan henkilöstöllenne pääsy. Tradey toimii selaimessa.',
    },
    nl: {
      tagline: 'leveranciersoffertes, marges en orderconcepten',
      description: 'Tradey bundelt leveranciersoffertes, brondocumenten, margeberekeningen en orderconcepten voor handelsteams. Een persoon neemt elke beslissing.',
      what: 'Tradey is een werkruimte op het web voor teams die goederen kopen en verkopen. Het houdt leveranciersoffertes, de documenten erachter, producten, leveranciers en margeberekeningen bij elkaar. Tradey bereidt het werk voor, en een persoon neemt de beslissing.',
      who: 'Handelsteams die offertes van meerdere leveranciers verzamelen en voorwaarden en marges moeten vergelijken voordat ze kopen. Het idee komt uit de voedselhandel, waar veel werk in berichten en spreadsheets gebeurt.',
      features: [
        ['Leveranciersoffertes', 'Maak een offerteconcept, plak de oorspronkelijke tekst van de leverancier en controleer elk veld daartegen. De geschiedenis blijft bewaard.'],
        ['Documenten', 'Upload tekst-, PDF-, JPEG- of PNG-bestanden, corrigeer de velden en keur ze goed tot een offerteconcept.'],
        ['Marges', 'Voeg kosten toe aan een offerte en zie de marge voordat je beslist.'],
        ['Producten en leveranciers', 'Houd een catalogus van producten en leveranciers bij, met versies van elk productprofiel.'],
        ['Orderconcepten', 'Zet koper, leverancier, product en voorwaarden samen in een concept.'],
        ['Contacten en rollen', 'Importeer contacten uit een .vcf-bestand en beheer vestigingen, personen en rollen.'],
      ],
      start: 'Schrijf ons hoe je vandaag offertes verzamelt. We spreken de eerste werkstroom met je af, richten je werkruimte in en geven je mensen toegang. Tradey werkt in de browser.',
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
    sv: {
      tagline: 'mottagna varor och lager per plats',
      description: 'Producey registrerar mottagna varor och visar fabrikens lager per produkt, plats, batch och utgångsdatum. Se vad det gör i dag och hur ni börjar.',
      what: 'Producey är en webbapp för lagret i en fabrik. Ni registrerar produkter och lagerplatser, registrerar de varor ni tar emot och ser vad som finns i lager, var det ligger och vilken batch och vilket utgångsdatum det har.',
      who: 'Fabriker som lagrar färdiga varor och vill ha en gemensam bild av vad som kommit in och var det finns.',
      features: [
        ['Lageröversikt', 'Hitta en produkt på nummer eller namn, och se totalsaldot och lagret på varje plats.'],
        ['Mottagna varor', 'Registrera ett mottagande med antal, plats och en valfri anteckning.'],
        ['Batch och utgångsdatum', 'Välj per produkt om batch och utgångsdatum måste fyllas i vid mottagande.'],
        ['Produkter och platser', 'Skapa produkter i en av sju enheter och sätt upp era egna lagerplatser.'],
        ['Historik', 'Se tidigare mottaganden för varje produkt och plats.'],
        ['Roller', 'Administratörer hanterar produkter och platser, och medarbetare registrerar mottaganden.'],
      ],
      start: 'Skriv till oss om vad ni tillverkar och hur ni registrerar lager i dag. Vi stämmer av med er om mottagna varor är rätt ställe att börja, och ger era medarbetare åtkomst. Producey körs i webbläsaren på dator och telefon, på engelska.',
    },
    nb: {
      tagline: 'varemottak og lager per lokasjon',
      description: 'Producey registrerer mottatte varer og viser fabrikkens lager per vare, lokasjon, batch og utløpsdato. Se hva det gjør i dag, og hvordan dere starter.',
      what: 'Producey er en nettapp for lageret på en fabrikk. Dere oppretter varer og lagerlokasjoner, registrerer varene dere mottar, og ser hva som er på lager, hvor det ligger, og hvilken batch og utløpsdato det har.',
      who: 'Fabrikker som har ferdigvarer på lager og vil ha ett felles overblikk over hva som er kommet inn, og hvor det ligger.',
      features: [
        ['Lageroversikt', 'Finn en vare på nummer eller navn, og se totalbeholdningen og beholdningen på hver lokasjon.'],
        ['Varemottak', 'Registrer et mottak med antall, lokasjon og et valgfritt notat.'],
        ['Batch og utløp', 'Velg for hver vare om batch og utløpsdato må fylles ut ved mottak.'],
        ['Varer og lokasjoner', 'Opprett varer i en av sju enheter, og sett opp egne lagerlokasjoner.'],
        ['Historikk', 'Se tidligere mottak for hver vare og lokasjon.'],
        ['Roller', 'Administratorer styrer varer og lokasjoner, og medarbeidere registrerer mottak.'],
      ],
      start: 'Skriv til oss om hva dere lager, og hvordan dere registrerer lager i dag. Vi avklarer sammen om varemottak er riktig sted å starte, og gir medarbeiderne tilgang. Producey kjører i nettleseren på datamaskin og telefon, på engelsk.',
    },
    de: {
      tagline: 'Wareneingang und Bestand nach Ort',
      description: 'Producey erfasst eingegangene Waren und zeigt den Fabrikbestand nach Produkt, Ort, Charge und Ablaufdatum. Sehen Sie, was es heute kann und wie Sie starten.',
      what: 'Producey ist eine Web-App für das Lager in einer Fabrik. Sie legen Produkte und Lagerorte an, erfassen die Waren, die Sie erhalten, und sehen, was auf Lager ist, wo es liegt und welche Charge und welches Ablaufdatum es hat.',
      who: 'Fabriken, die Fertigwaren lagern und eine gemeinsame Übersicht darüber wollen, was eingegangen ist und wo es liegt.',
      features: [
        ['Bestandsübersicht', 'Ein Produkt über Nummer oder Namen finden und den Gesamtbestand sowie den Bestand an jedem Ort sehen.'],
        ['Wareneingang', 'Einen Eingang mit Menge, Ort und einer optionalen Notiz erfassen.'],
        ['Charge und Ablaufdatum', 'Pro Produkt festlegen, ob Charge und Ablaufdatum beim Eingang ausgefüllt werden müssen.'],
        ['Produkte und Orte', 'Produkte in einer von sieben Einheiten anlegen und eigene Lagerorte einrichten.'],
        ['Historie', 'Frühere Eingänge für jedes Produkt und jeden Ort sehen.'],
        ['Rollen', 'Administratoren verwalten Produkte und Orte, Mitarbeitende erfassen Eingänge.'],
      ],
      start: 'Schreiben Sie uns, was Sie herstellen und wie Sie den Bestand heute erfassen. Wir klären mit Ihnen, ob der Wareneingang der richtige Einstieg ist, und geben Ihren Mitarbeitenden Zugang. Producey läuft im Browser auf Computer und Telefon, auf Englisch.',
    },
    fi: {
      tagline: 'vastaanotetut tavarat ja varasto sijainnin mukaan',
      description: 'Producey kirjaa vastaanotetut tavarat ja näyttää varaston tuotteen, sijainnin ja erän mukaan. Katso, mitä se tekee ja miten aloittaa.',
      what: 'Producey on verkkosovellus tehtaan varastoon. Rekisteröitte tuotteet ja varastopaikat, kirjaatte vastaanottamanne tavarat ja näette, mitä on varastossa, missä se on ja mikä erä ja viimeinen käyttöpäivä sillä on.',
      who: 'Tehtaat, jotka varastoivat valmiita tuotteita ja haluavat yhden yhteisen näkymän siitä, mitä on tullut sisään ja missä se on.',
      features: [
        ['Varastonäkymä', 'Etsi tuote numerolla tai nimellä ja näe kokonaismäärä sekä varasto kussakin sijainnissa.'],
        ['Vastaanotetut tavarat', 'Kirjaa vastaanotto määrällä, sijainnilla ja valinnaisella huomautuksella.'],
        ['Erä ja viimeinen käyttöpäivä', 'Valitse tuotteittain, onko erä ja viimeinen käyttöpäivä täytettävä vastaanotossa.'],
        ['Tuotteet ja sijainnit', 'Luo tuotteita yhdessä seitsemästä yksiköstä ja määritä omat varastopaikkanne.'],
        ['Historia', 'Näe aiemmat vastaanotot kullekin tuotteelle ja sijainnille.'],
        ['Roolit', 'Ylläpitäjät hallitsevat tuotteita ja sijainteja, ja työntekijät kirjaavat vastaanotot.'],
      ],
      start: 'Kirjoita meille, mitä valmistatte ja miten kirjaatte varastoa tänään. Selvitämme yhdessä, onko tavaroiden vastaanotto oikea aloituskohta, ja annamme henkilöstöllenne pääsyn. Producey toimii selaimessa tietokoneella ja puhelimella, englanniksi.',
    },
    nl: {
      tagline: 'ontvangen goederen en voorraad per locatie',
      description: 'Producey legt ontvangen goederen vast en toont de fabrieksvoorraad per product, locatie, batch en houdbaarheidsdatum. Zie wat het vandaag doet en hoe je begint.',
      what: 'Producey is een webapp voor de voorraad in een fabriek. Je registreert producten en opslaglocaties, legt de goederen vast die je ontvangt en ziet wat er op voorraad is, waar het ligt en welke batch en houdbaarheidsdatum het heeft.',
      who: 'Fabrieken die eindproducten opslaan en één gedeeld overzicht willen van wat er binnenkwam en waar het ligt.',
      features: [
        ['Voorraadoverzicht', 'Zoek een product op nummer of naam, en zie het totaal en de voorraad op elke locatie.'],
        ['Ontvangen goederen', 'Leg een ontvangst vast met aantal, locatie en een optionele notitie.'],
        ['Batch en houdbaarheid', 'Kies per product of batch en houdbaarheidsdatum bij ontvangst moeten worden ingevuld.'],
        ['Producten en locaties', 'Maak producten aan in een van zeven eenheden en richt je eigen opslaglocaties in.'],
        ['Geschiedenis', 'Zie eerdere ontvangsten voor elk product en elke locatie.'],
        ['Rollen', 'Beheerders beheren producten en locaties, en medewerkers leggen ontvangsten vast.'],
      ],
      start: 'Schrijf ons wat je maakt en hoe je vandaag voorraad bijhoudt. We kijken samen of ontvangen goederen de juiste start is, en geven je mensen toegang. Producey werkt in de browser op computer en telefoon, in het Engels.',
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
    sv: {
      tagline: 'inköpsorder som delas av kund och speditör',
      description: 'Shippy är en portal där fraktkunder och deras speditör delar inköpsorder, dokument, meddelanden och leveransstatus på ett ställe.',
      what: 'Shippy är en kundportal för frakt. Kunden och speditören arbetar på samma inköpsorder, med rader, dokument, meddelanden och status, från order till leverans.',
      who: 'Speditörer och de kunder de flyttar varor för. Det passar team som i dag följer upp inköpsorder i e-post och kalkylblad.',
      features: [
        ['Inköpsorder', 'Skapa, godkänn och följ inköpsorder, och hitta dem igen med sökning.'],
        ['Import av rader', 'Hämta orderrader från en CSV- eller Excel-fil.'],
        ['Dokument och meddelanden', 'Håll filer, länkar och meddelanden på den order de hör till.'],
        ['Delleveranser', 'Registrera vad som har kommit, och följ upp det som saknas.'],
        ['Skadeärenden', 'Anmäl skada med underlag, och registrera beslutet.'],
        ['Översikt', 'Se order över kunder, med analyser som bygger på orderdata.'],
      ],
      start: 'Skriv till oss om hur ni delar order och dokument med era kunder eller er speditör i dag. Vi kommer överens om det första arbetsflödet, sätter upp ert arbetsområde och ger era medarbetare åtkomst. Shippy körs i webbläsaren på dator och telefon, på danska och engelska.',
    },
    nb: {
      tagline: 'innkjøpsordrer delt mellom kunde og speditør',
      description: 'Shippy er en portal der fraktkunder og speditøren deres deler innkjøpsordrer, dokumenter, meldinger og leveringsstatus på ett sted.',
      what: 'Shippy er en kundeportal for frakt. Kunden og speditøren arbeider på den samme innkjøpsordren, med linjer, dokumenter, meldinger og status, fra ordre til levering.',
      who: 'Speditører og kundene de flytter varer for. Det passer team som i dag følger opp innkjøpsordrer i e-post og regneark.',
      features: [
        ['Innkjøpsordrer', 'Opprett, godkjenn og følg innkjøpsordrer, og finn dem igjen med søk.'],
        ['Import av linjer', 'Hent ordrelinjer inn fra en CSV- eller Excel-fil.'],
        ['Dokumenter og meldinger', 'Samle filer, lenker og meldinger på den ordren de hører til.'],
        ['Delleveringer', 'Registrer hva som har kommet, og følg opp det som mangler.'],
        ['Skadesaker', 'Meld en skade med dokumentasjon, og registrer avgjørelsen.'],
        ['Oversikt', 'Se ordrer på tvers av kunder, med analyser som bygger på ordredata.'],
      ],
      start: 'Skriv til oss om hvordan dere deler ordrer og dokumenter med kundene eller speditøren i dag. Vi avtaler den første arbeidsgangen, setter opp arbeidsområdet og gir medarbeiderne tilgang. Shippy kjører i nettleseren på datamaskin og telefon, på dansk og engelsk.',
    },
    de: {
      tagline: 'Bestellungen, die Kunde und Spediteur teilen',
      description: 'Shippy ist ein Portal, in dem Frachtkunden und ihr Spediteur Bestellungen, Dokumente, Nachrichten und Lieferstatus an einem Ort teilen.',
      what: 'Shippy ist ein Kundenportal für Fracht. Kunde und Spediteur arbeiten an derselben Bestellung, mit Positionen, Dokumenten, Nachrichten und Status, von der Bestellung bis zur Lieferung.',
      who: 'Spediteure und die Kunden, für die sie Waren bewegen. Es passt zu Teams, die Bestellungen heute in E-Mail und Tabellen nachverfolgen.',
      features: [
        ['Bestellungen', 'Bestellungen anlegen, freigeben und verfolgen und mit der Suche wiederfinden.'],
        ['Import von Positionen', 'Bestellpositionen aus einer CSV- oder Excel-Datei übernehmen.'],
        ['Dokumente und Nachrichten', 'Dateien, Links und Nachrichten bei der Bestellung halten, zu der sie gehören.'],
        ['Teillieferungen', 'Erfassen, was angekommen ist, und nachverfolgen, was fehlt.'],
        ['Schadensfälle', 'Einen Schaden mit Nachweisen melden und die Entscheidung festhalten.'],
        ['Übersicht', 'Bestellungen über Kunden hinweg sehen, mit Auswertungen auf den Bestelldaten.'],
      ],
      start: 'Schreiben Sie uns, wie Sie heute Bestellungen und Dokumente mit Ihren Kunden oder Ihrem Spediteur teilen. Wir vereinbaren den ersten Ablauf, richten Ihren Arbeitsbereich ein und geben Ihren Mitarbeitenden Zugang. Shippy läuft im Browser auf Computer und Telefon, auf Dänisch und Englisch.',
    },
    fi: {
      tagline: 'ostotilaukset, jotka asiakas ja huolitsija jakavat',
      description: 'Shippy on portaali, jossa rahtiasiakkaat ja heidän huolitsijansa jakavat ostotilaukset, asiakirjat, viestit ja toimituksen tilan yhdessä paikassa.',
      what: 'Shippy on asiakasportaali rahdille. Asiakas ja huolitsija työskentelevät samalla ostotilauksella, sen riveillä, asiakirjoilla, viesteillä ja tilalla, tilauksesta toimitukseen.',
      who: 'Huolitsijat ja asiakkaat, joiden tavaroita he siirtävät. Se sopii tiimeille, jotka seuraavat ostotilauksia tänään sähköpostissa ja taulukoissa.',
      features: [
        ['Ostotilaukset', 'Luo, hyväksy ja seuraa ostotilauksia ja löydä ne uudelleen haulla.'],
        ['Rivien tuonti', 'Tuo tilausrivit CSV- tai Excel-tiedostosta.'],
        ['Asiakirjat ja viestit', 'Pidä tiedostot, linkit ja viestit siinä tilauksessa, johon ne kuuluvat.'],
        ['Osatoimitukset', 'Kirjaa, mitä on saapunut, ja seuraa, mitä puuttuu.'],
        ['Vahinkoilmoitukset', 'Ilmoita vahinko todisteineen ja kirjaa päätös.'],
        ['Yleiskuva', 'Näe tilaukset asiakkaiden yli, analytiikalla joka perustuu tilaustietoihin.'],
      ],
      start: 'Kirjoita meille, miten jaatte tänään tilauksia ja asiakirjoja asiakkaidenne tai huolitsijanne kanssa. Sovitaan ensimmäinen työnkulku, perustetaan työtila ja annetaan henkilöstöllenne pääsy. Shippy toimii selaimessa tietokoneella ja puhelimella, tanskaksi ja englanniksi.',
    },
    nl: {
      tagline: 'inkooporders gedeeld door klant en expediteur',
      description: 'Shippy is een portaal waar vrachtklanten en hun expediteur inkooporders, documenten, berichten en leveringsstatus op één plek delen.',
      what: 'Shippy is een klantportaal voor vracht. De klant en de expediteur werken aan dezelfde inkooporder, met regels, documenten, berichten en status, van order tot levering.',
      who: 'Expediteurs en de klanten voor wie zij goederen vervoeren. Het past bij teams die inkooporders nu in e-mail en spreadsheets opvolgen.',
      features: [
        ['Inkooporders', 'Maak, keur en volg inkooporders, en vind ze terug met zoeken.'],
        ['Import van regels', 'Haal orderregels binnen uit een CSV- of Excel-bestand.'],
        ['Documenten en berichten', 'Houd bestanden, links en berichten bij de order waar ze bij horen.'],
        ['Deelleveringen', 'Leg vast wat er is aangekomen, en volg op wat ontbreekt.'],
        ['Schadeclaims', 'Meld schade met bewijs, en leg de beslissing vast.'],
        ['Overzicht', 'Zie orders over klanten heen, met analyses op basis van de ordergegevens.'],
      ],
      start: 'Schrijf ons hoe je vandaag orders en documenten deelt met je klanten of je expediteur. We spreken de eerste werkwijze af, zetten je werkruimte op en geven je mensen toegang. Shippy werkt in de browser op computer en telefoon, in het Deens en het Engels.',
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
    sv: {
      tagline: 'butiksleveranser, mottagna varor och avvikelser',
      description: 'Roady ger butiker och huvudkontor en gemensam bild av leveranser: orderstatus, planerade stopp, mottagna varor, differenser och avvikelser.',
      what: 'Roady är ett arbetsområde på webben för leveranser till butiker. Butiker och huvudkontor ser samma order, sändningsstatus och dokument, räknar det som kommit och reder ut differenser tillsammans.',
      who: 'Företag med flera butiker, där butikspersonalen tar emot varor och koordinatorer på huvudkontoret följer upp. Disponenter kan använda listan över avvikelser.',
      features: [
        ['Order och sändningar', 'Sök och filtrera order, och se status och historik för varje sändning.'],
        ['Leveransfönster', 'Jämför förväntad eller registrerad ankomst med det avtalade tidsfönstret.'],
        ['Mottagna varor', 'Räkna varorna, registrera differenser och lägg till ett foto.'],
        ['Huvudkontor', 'Se butiker och planerade stopp på en karta, svara på frågor från butiker och ta ställning till differenser.'],
        ['Tulldokument', 'Ladda upp och hämta PDF-, PNG- och JPEG-filer på sändningen.'],
        ['Avvikelser', 'Tilldela, kvittera, lös och öppna leveranser som behöver uppmärksamhet igen.'],
      ],
      start: 'Be oss om en genomgång. Sedan tittar vi på var era leveransdata kommer ifrån och kommer överens om det första arbetsflödet. Roady körs i webbläsaren på dator och telefon, på engelska, danska, tyska, svenska och norska.',
    },
    nb: {
      tagline: 'butikkleveringer, varemottak og avvik',
      description: 'Roady gir butikker og hovedkontor ett overblikk over leveringer: ordrestatus, planlagte stopp, varemottak, differanser og avvik.',
      what: 'Roady er et arbeidsområde på nettet for leveringer til butikker. Butikker og hovedkontor ser de samme ordrene, forsendelsesstatus og dokumenter, teller det som er kommet, og avklarer differanser sammen.',
      who: 'Virksomheter med flere butikker, der butikkpersonalet tar imot varer og koordinatorer på hovedkontoret følger opp. Disponenter kan bruke listen over avvik.',
      features: [
        ['Ordrer og forsendelser', 'Søk og filtrer i ordrer, og se status og historikk for hver forsendelse.'],
        ['Leveringsvindu', 'Sammenlign forventet eller registrert ankomst med det avtalte tidsrommet.'],
        ['Varemottak', 'Tell varene, registrer differanser og legg til et foto.'],
        ['Hovedkontor', 'Se butikker og planlagte stopp på et kart, svar på spørsmål fra butikker og ta stilling til differanser.'],
        ['Tolldokumenter', 'Last opp og hent PDF-, PNG- og JPEG-filer på forsendelsen.'],
        ['Avvik', 'Tildel, kvitter for, løs og gjenåpne leveringer som trenger oppmerksomhet.'],
      ],
      start: 'Be oss om en gjennomgang. Deretter ser vi på hvor leveringsdataene deres kommer fra, og avtaler den første arbeidsgangen. Roady kjører i nettleseren på datamaskin og telefon, på engelsk, dansk, tysk, svensk og norsk.',
    },
    de: {
      tagline: 'Filiallieferungen, Wareneingang und Abweichungen',
      description: 'Roady gibt Filialen und der Zentrale eine gemeinsame Sicht auf Lieferungen: Bestellstatus, geplante Stopps, Wareneingang, Differenzen und Abweichungen.',
      what: 'Roady ist ein Web-Arbeitsbereich für Lieferungen an Filialen. Filialen und Zentrale sehen dieselben Bestellungen, denselben Sendungsstatus und dieselben Dokumente, zählen, was angekommen ist, und klären Differenzen gemeinsam.',
      who: 'Unternehmen mit mehreren Filialen, in denen das Filialpersonal Waren annimmt und Koordinatoren in der Zentrale nachverfolgen. Disponenten können die Liste der Abweichungen nutzen.',
      features: [
        ['Bestellungen und Sendungen', 'Bestellungen suchen und filtern und Status und Historie jeder Sendung sehen.'],
        ['Lieferfenster', 'Die erwartete oder erfasste Ankunft mit dem vereinbarten Zeitfenster vergleichen.'],
        ['Wareneingang', 'Die Waren zählen, Differenzen erfassen und ein Foto hinzufügen.'],
        ['Zentrale', 'Filialen und geplante Stopps auf einer Karte sehen, Fragen aus Filialen beantworten und über Differenzen entscheiden.'],
        ['Zolldokumente', 'PDF-, PNG- und JPEG-Dateien an der Sendung hoch- und herunterladen.'],
        ['Abweichungen', 'Lieferungen, die Aufmerksamkeit brauchen, zuweisen, bestätigen, lösen und wieder öffnen.'],
      ],
      start: 'Bitten Sie uns um eine Einführung. Danach sehen wir, woher Ihre Lieferdaten kommen, und vereinbaren den ersten Ablauf. Roady läuft im Browser auf Computer und Telefon, auf Englisch, Dänisch, Deutsch, Schwedisch und Norwegisch.',
    },
    fi: {
      tagline: 'myymälätoimitukset, vastaanotetut tavarat ja poikkeamat',
      description: 'Roady antaa myymälöille ja pääkonttorille yhden näkymän toimituksiin: tilauksen tila, suunnitellut pysähdykset, vastaanotetut tavarat, erot ja poikkeamat.',
      what: 'Roady on verkkotyötila toimituksiin myymälöihin. Myymälät ja pääkonttori näkevät samat tilaukset, lähetyksen tilan ja asiakirjat, laskevat saapuneet tavarat ja selvittävät erot yhdessä.',
      who: 'Yritykset, joilla on useita myymälöitä, joissa myymälähenkilöstö vastaanottaa tavaroita ja pääkonttorin koordinaattorit seuraavat niitä. Disponentit voivat käyttää poikkeamalistaa.',
      features: [
        ['Tilaukset ja lähetykset', 'Hae ja suodata tilauksia ja näe kunkin lähetyksen tila ja historia.'],
        ['Toimitusikkuna', 'Vertaa odotettua tai kirjattua saapumista sovittuun aikaikkunaan.'],
        ['Vastaanotetut tavarat', 'Laske tavarat, kirjaa erot ja lisää valokuva.'],
        ['Pääkonttori', 'Näe myymälät ja suunnitellut pysähdykset kartalla, vastaa myymälöiden kysymyksiin ja päätä eroista.'],
        ['Tulliasiakirjat', 'Lataa PDF-, PNG- ja JPEG-tiedostoja lähetykseen ja sieltä pois.'],
        ['Poikkeamat', 'Osoita, kuittaa, ratkaise ja avaa uudelleen toimitukset, jotka tarvitsevat huomiota.'],
      ],
      start: 'Pyydä meiltä esittely. Sitten katsomme, mistä toimitustietonne tulevat, ja sovimme ensimmäisen työnkulun. Roady toimii selaimessa tietokoneella ja puhelimella, englanniksi, tanskaksi, saksaksi, ruotsiksi ja norjaksi.',
    },
    nl: {
      tagline: 'winkelleveringen, ontvangen goederen en uitzonderingen',
      description: 'Roady geeft winkels en het hoofdkantoor één overzicht van leveringen: orderstatus, geplande stops, ontvangen goederen, verschillen en uitzonderingen.',
      what: 'Roady is een webwerkruimte voor leveringen aan winkels. Winkels en het hoofdkantoor zien dezelfde orders, zendingstatus en documenten, tellen wat er is aangekomen en lossen verschillen samen op.',
      who: 'Bedrijven met meerdere winkels, waar winkelpersoneel goederen ontvangt en coördinatoren op het hoofdkantoor opvolgen. Dispatchers kunnen de lijst met uitzonderingen gebruiken.',
      features: [
        ['Orders en zendingen', 'Zoek en filter orders, en zie de status en geschiedenis van elke zending.'],
        ['Leveringsvenster', 'Vergelijk de verwachte of vastgelegde aankomst met het afgesproken venster.'],
        ['Ontvangen goederen', 'Tel de goederen, leg verschillen vast en voeg een foto toe.'],
        ['Hoofdkantoor', 'Zie winkels en geplande stops op een kaart, beantwoord vragen van winkels en beslis over verschillen.'],
        ['Douanedocumenten', 'Upload en download PDF-, PNG- en JPEG-bestanden bij de zending.'],
        ['Uitzonderingen', 'Wijs leveringen toe die aandacht nodig hebben, bevestig ze, los ze op en heropen ze.'],
      ],
      start: 'Vraag ons om een rondleiding. Daarna kijken we waar je leveringsgegevens vandaan komen en spreken we de eerste werkwijze af. Roady werkt in de browser op computer en telefoon, in het Engels, Deens, Duits, Zweeds en Noors.',
    },
  },
};

const home = localeHome;
const address = (locale, id) => `${home(locale)}products/${id}/`;
function read(locale, id, snapshot) {
  const locales = completeAzureHomepageContent(snapshot);
  if (!Object.hasOwn(locales, locale) || !Object.hasOwn(products, id)) throw new Error('Unsupported product page');
  return { t: labels[locale], text: products[id][locale], modules: locales[locale], name: productNames[id] };
}
const enquiry = (locale, id) => home(locale) + 'contact/?product=' + id;

// Each product page has its own hero shape and its own stops, so the four pages do not look alike.
const productJourney = {
  tradey: {
    hero: 'hero', heroKind: 'image',
    stops: [
      { shape: 'tall', kind: 'image', en: 'The offer', da: 'Tilbuddet', sv: 'Offerten', nb: 'Tilbudet', de: 'Das Angebot', fi: 'Tarjous', nl: 'De offerte' },
      { shape: 'square', kind: 'image', en: 'The document', da: 'Bilaget', sv: 'Underlaget', nb: 'Bilaget', de: 'Der Beleg', fi: 'Asiakirja', nl: 'Het document' },
      { shape: 'wide', kind: 'video', en: 'The order draft', da: 'Ordrekladden', sv: 'Orderutkastet', nb: 'Ordreutkastet', de: 'Der Auftragsentwurf', fi: 'Tilausluonnos', nl: 'Het orderconcept' },
    ],
    en: { media: 'Offers and papers on the table', bullets: ['Gather supplier offers', 'See the margin before you buy', 'Make an order draft'] },
    da: { media: 'Tilbud og papirer på bordet', bullets: ['Saml leverandørtilbud', 'Se avancen før I køber', 'Lav en ordrekladde'] },
    sv: { media: 'Offerter och papper på bordet', bullets: ['Samla leverantörsofferter', 'Se marginalen innan ni köper', 'Gör ett orderutkast'] },
    nb: { media: 'Tilbud og papirer på bordet', bullets: ['Samle leverandørtilbud', 'Se marginen før dere kjøper', 'Lag et ordreutkast'] },
    de: { media: 'Angebote und Papiere auf dem Tisch', bullets: ['Lieferantenangebote sammeln', 'Die Marge vor dem Kauf sehen', 'Einen Auftragsentwurf machen'] },
    fi: { media: 'Tarjoukset ja paperit pöydällä', bullets: ['Kokoa toimittajien tarjoukset', 'Näe kate ennen ostoa', 'Tee tilausluonnos'] },
    nl: { media: 'Offertes en papieren op tafel', bullets: ['Verzamel leveranciersoffertes', 'Zie de marge voordat je koopt', 'Maak een orderconcept'] },
  },
  producey: {
    hero: 'wide', heroKind: 'image',
    stops: [
      { shape: 'tall', kind: 'image', en: 'The shelf', da: 'Hylden', sv: 'Hyllan', nb: 'Hyllen', de: 'Das Regal', fi: 'Hylly', nl: 'Het rek' },
      { shape: 'wide', kind: 'video', en: 'Goods received', da: 'Modtagelsen', sv: 'Mottagningen', nb: 'Mottaket', de: 'Der Wareneingang', fi: 'Vastaanotto', nl: 'De ontvangst' },
    ],
    en: { media: 'The factory stockroom', bullets: ['Record goods that arrive', 'See where the goods are', 'Keep batch and expiry'] },
    da: { media: 'Lageret på fabrikken', bullets: ['Registrér varer der kommer ind', 'Se hvor varen ligger', 'Hold styr på batch og udløb'] },
    sv: { media: 'Lagret i fabriken', bullets: ['Registrera varor som kommer in', 'Se var varan ligger', 'Håll koll på batch och utgångsdatum'] },
    nb: { media: 'Lageret på fabrikken', bullets: ['Registrer varer som kommer inn', 'Se hvor varen ligger', 'Hold styr på batch og utløp'] },
    de: { media: 'Das Lager in der Fabrik', bullets: ['Eingehende Waren erfassen', 'Sehen, wo die Ware liegt', 'Charge und Ablaufdatum behalten'] },
    fi: { media: 'Tehtaan varasto', bullets: ['Kirjaa saapuvat tavarat', 'Näe, missä tavara on', 'Pidä erä ja viimeinen käyttöpäivä'] },
    nl: { media: 'Het magazijn in de fabriek', bullets: ['Leg goederen vast die binnenkomen', 'Zie waar de goederen liggen', 'Houd batch en houdbaarheid bij'] },
  },
  shippy: {
    hero: 'photo', heroKind: 'image',
    stops: [
      { shape: 'square', kind: 'image', en: 'The order', da: 'Ordren', sv: 'Ordern', nb: 'Ordren', de: 'Die Bestellung', fi: 'Tilaus', nl: 'De order' },
      { shape: 'wide', kind: 'video', en: 'The delivery', da: 'Leveringen', sv: 'Leveransen', nb: 'Leveringen', de: 'Die Lieferung', fi: 'Toimitus', nl: 'De levering' },
    ],
    en: { media: 'Customer and forwarder on the same order', bullets: ['Share the order with the forwarder', 'Keep documents on the order', 'See what has been delivered'] },
    da: { media: 'Kunde og speditør om samme ordre', bullets: ['Del ordren med speditøren', 'Saml dokumenter på ordren', 'Se hvad der er leveret'] },
    sv: { media: 'Kund och speditör om samma order', bullets: ['Dela ordern med speditören', 'Samla dokument på ordern', 'Se vad som har levererats'] },
    nb: { media: 'Kunde og speditør om samme ordre', bullets: ['Del ordren med speditøren', 'Samle dokumenter på ordren', 'Se hva som er levert'] },
    de: { media: 'Kunde und Spediteur an derselben Bestellung', bullets: ['Die Bestellung mit dem Spediteur teilen', 'Dokumente bei der Bestellung sammeln', 'Sehen, was geliefert wurde'] },
    fi: { media: 'Asiakas ja huolitsija saman tilauksen äärellä', bullets: ['Jaa tilaus huolitsijan kanssa', 'Kokoa asiakirjat tilaukseen', 'Näe, mitä on toimitettu'] },
    nl: { media: 'Klant en expediteur bij dezelfde order', bullets: ['Deel de order met de expediteur', 'Verzamel documenten bij de order', 'Zie wat er is geleverd'] },
  },
  roady: {
    hero: 'hero', heroKind: 'video',
    stops: [
      { shape: 'wide', kind: 'image', en: 'The stops', da: 'Stoppene', sv: 'Stoppen', nb: 'Stoppene', de: 'Die Stopps', fi: 'Pysähdykset', nl: 'De stops' },
      { shape: 'tall', kind: 'image', en: 'Goods received', da: 'Varemodtagelsen', sv: 'Varumottagningen', nb: 'Varemottaket', de: 'Der Wareneingang', fi: 'Tavaran vastaanotto', nl: 'De goederenontvangst' },
    ],
    en: { media: 'Delivery at the store', bullets: ['See planned stops', 'Count the goods when they arrive', 'Follow up on what is missing'] },
    da: { media: 'Levering ved butikken', bullets: ['Se planlagte stop', 'Tæl varerne når de kommer', 'Følg op på det der mangler'] },
    sv: { media: 'Leverans vid butiken', bullets: ['Se planerade stopp', 'Räkna varorna när de kommer', 'Följ upp det som saknas'] },
    nb: { media: 'Levering ved butikken', bullets: ['Se planlagte stopp', 'Tell varene når de kommer', 'Følg opp det som mangler'] },
    de: { media: 'Lieferung am Laden', bullets: ['Geplante Stopps sehen', 'Die Ware zählen, wenn sie ankommt', 'Nachverfolgen, was fehlt'] },
    fi: { media: 'Toimitus myymälässä', bullets: ['Näe suunnitellut pysähdykset', 'Laske tavarat, kun ne saapuvat', 'Seuraa, mitä puuttuu'] },
    nl: { media: 'Levering bij de winkel', bullets: ['Zie geplande stops', 'Tel de goederen wanneer ze aankomen', 'Volg op wat ontbreekt'] },
  },
};

const pictureWord = { en: 'Picture', da: 'Billede', sv: 'Bild', nb: 'Bilde', de: 'Bild', fi: 'Kuva', nl: 'Afbeelding' };
const mediaWord = (locale, kind) => kind === 'video' ? 'Video' : pictureWord[locale];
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

export function renderAzureProductPage(locale, id, snapshot, { whatsapp: number = whatsappNumber } = {}) {
  const { t, text, modules, name } = read(locale, id, snapshot);
  const url = origin + address(locale, id);
  const journey = productJourney[id];
  const story = journey[locale];
  const section = (heading, body) => `<section>\n      <h2>${heading}</h2>\n      ${body}\n    </section>`;
  const paragraph = value => `<p>${escapeText(value)}</p>`;
  const form = `<a class="button button-primary" data-kind="nav" href="${enquiry(locale, id)}">${t.cta} ${name}</a>`;
  // Both buttons name the product, so we know what the question is about: the form chooses it, WhatsApp suggests a text.
  const whatsapp = whatsappLink(number, t.message(name));
  const contactActions = whatsapp
    ? `<p class="minimum-hero-actions">${form} ${whatsappButton(locale, whatsapp)}</p>` : `<p>${form}</p>`;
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
      ${contactActions}
      </div>
      ${productPlaceholder(locale, story.media, journey.heroKind, journey.hero)}
    </section>
    <div class="page-body">
    ${stops}
    ${section(`${t.what} ${name}?`, paragraph(text.what))}
    ${section(t.who, paragraph(text.who))}
    ${section(t.features, `<div class="grid">${text.features.map(([title, body]) =>
    `<div class="card"><h3>${escapeText(title)}</h3>${paragraph(body)}</div>`).join('\n      ')}</div>`)}
    ${section(t.start, paragraph(text.start) + `\n      ${contactActions}`)}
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
export function renderAzureProductMarkdown(locale, id, snapshot, { whatsapp: number = whatsappNumber } = {}) {
  const { t, text, modules, name } = read(locale, id, snapshot);
  const whatsapp = whatsappLink(number, t.message(name));
  const list = items => items.map(item => '- ' + item).join('\n');
  const others = publicLocales.filter(item => item !== locale).map(item =>
    `[${localeNames[item]}](${origin}${address(item, id)})`).join(' · ');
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
    ...(whatsapp ? [`[${copy[locale].whatsapp}](${whatsapp})`] : []),
    `## ${t.price}`, escapeMarkdown(modules.pricing.intro),
    `## ${t.others}`, list(agentProductIds.filter(item => item !== id).map(item =>
      `[${productNames[item]}](${origin}${address(locale, item)}): ${escapeMarkdown(modules.products[item])}`)),
    '---', `[${t.home}](${origin}${home(locale)}) · ${others}`,
  ].join('\n\n') + '\n';
}

export async function renderAzureProductPages(root, snapshot, options) {
  const content = snapshot === undefined ? JSON.parse(await readFile(join(root, publicHomeFile), 'utf8')) : snapshot;
  return new Map(publicLocales.flatMap(locale => agentProductIds.flatMap(id => {
    const folder = address(locale, id).slice(1);
    return [[folder + 'index.html', renderAzureProductPage(locale, id, content, options)], [folder + 'index.md', renderAzureProductMarkdown(locale, id, content, options)]];
  })));
}
