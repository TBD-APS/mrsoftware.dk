import { localeHome } from './azure-locales.mjs';

const pages = {
  en: {
    crumb: 'Security &amp; data privacy', label: 'Trust &amp; transparency', title: 'Security and data privacy',
    lead: 'Your data belongs to you. We keep access closed, ask a person before anything important happens, and write down what was done. Here is how it works, in plain language.',
    jumps: 'On this page', security: 'Security', privacy: 'Privacy',
    securityLead: 'We would rather say no than guess. Nothing is open until someone gives access, and important changes wait for a person to approve them.',
    cards: [
      ['Closed by default', 'No person, tool or AI assistant gets access on its own. Access is tied to a named task, and it can be taken back.'],
      ['A person says yes', 'Anything important — sending, paying, deleting or changing production — waits for a person to approve that exact action. The approval cannot be reused for something else.'],
      ['Your data stays yours', 'Each customer\'s data and logs are kept apart. An assistant working for one customer cannot read another customer\'s data.'],
      ['We write it down', 'Access, approvals and changes go into a log that cannot be quietly edited. If the log cannot be written, the action does not happen.'],
      ['Secrets stay locked', 'Passwords and keys live in a vault, not in the AI model or in the code. A task only gets time-limited access after a check.'],
    ],
    assistants: 'AI assistants work inside a boundary',
    assistantsText: 'Our assistants do routine work within the access they have been given. They must ask before anything important, and they can never change their own access, read secrets or edit the log.',
    note: 'No system can promise to stop every attack. We work to limit what a mistake can reach, and to make sure it can be found and fixed afterwards.',
    privacyLead: 'We only handle the data we need to run the system. Nothing more.',
    privacyCards: [
      ['What we store', 'Workflow events, who has access, approvals, log entries and simple performance data about the assistants.'],
      ['Why we store it', 'To run the system, keep it secure and make it better. We do not sell it.'],
      ['What we leave out', 'Logs use IDs, times and technical fingerprints instead of passwords or raw content. Secrets never enter the AI model.'],
      ['Your rights', 'You can ask what we store about you, and ask us to correct or delete it. Write to <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software follows the GDPR. We process data for a clear purpose, keep it to what is needed, and protect it with technical and organisational measures. Read more in <a href="/privacy-policy/">the privacy policy</a>.',
    fit: 'Security that fits your work',
    fitText: 'Security should support the work, not force everyone into the same workflow. We map your workflow and the systems you already use, agree who may do what, and test real cases with you before we promise an integration.',
    fitCta: 'Tell us about your customers, your field and the workflow you want to improve. <a href="/contact/">Talk to us about a tailored solution →</a>',
  },
  da: {
    crumb: 'Sikkerhed og databeskyttelse', label: 'Tillid og gennemsigtighed', title: 'Sikkerhed og dataprivatliv',
    lead: 'Dine data tilhører dig. Vi holder adgangen lukket, spørger en person, før noget vigtigt sker, og skriver ned, hvad der blev gjort. Her er, hvordan det hænger sammen — i et sprog, alle kan forstå.',
    jumps: 'På denne side', security: 'Sikkerhed', privacy: 'Privatliv',
    securityLead: 'Vi siger hellere nej end at gætte. Intet er åbent, før nogen giver adgang, og vigtige ændringer venter på, at en person godkender dem.',
    cards: [
      ['Lukket som standard', 'Hverken personer, værktøjer eller AI-assistenter får adgang af sig selv. Adgangen er knyttet til en navngivet opgave og kan tages tilbage.'],
      ['En person siger ja', 'Alt vigtigt — at sende, betale, slette eller ændre produktion — venter på, at en person godkender netop den handling. Godkendelsen kan ikke bruges til noget andet.'],
      ['Dine data bliver dine', 'Hver kundes data og logfiler holdes adskilt. En assistent, der arbejder for én kunde, kan ikke læse en anden kundes data.'],
      ['Vi skriver det ned', 'Adgang, godkendelser og ændringer havner i en log, der ikke kan ændres i det skjulte. Hvis loggen ikke kan skrives, sker handlingen ikke.'],
      ['Hemmeligheder forbliver låst', 'Adgangskoder og nøgler ligger i et pengeskab — ikke i AI-modellen eller i koden. En opgave får kun tidsbegrænset adgang efter et tjek.'],
    ],
    assistants: 'AI-assistenter arbejder inden for en grænse',
    assistantsText: 'Vores assistenter udfører rutinearbejde inden for den adgang, de har fået. De skal spørge, før noget vigtigt sker, og de kan aldrig ændre deres egen adgang, læse hemmeligheder eller redigere loggen.',
    note: 'Intet system kan love at stoppe alle angreb. Vi arbejder på at begrænse, hvor langt en fejl kan nå, og på at sikre, at den kan findes og rettes bagefter.',
    privacyLead: 'Vi behandler kun de data, vi skal bruge for at drive systemet. Ikke mere.',
    privacyCards: [
      ['Hvad vi gemmer', 'Arbejdsgangshændelser, hvem der har adgang, godkendelser, logposter og enkle ydelsesdata om assistenterne.'],
      ['Hvorfor vi gemmer det', 'For at drive systemet, holde det sikkert og gøre det bedre. Vi sælger det ikke.'],
      ['Hvad vi udelader', 'Logfiler bruger id\'er, tidspunkter og tekniske fingeraftryk i stedet for adgangskoder eller rå indhold. Hemmeligheder kommer aldrig ind i AI-modellen.'],
      ['Dine rettigheder', 'Du kan spørge, hvad vi gemmer om dig, og bede os rette eller slette det. Skriv til <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software følger GDPR. Vi behandler data med et klart formål, holder os til det nødvendige og beskytter dem med tekniske og organisatoriske foranstaltninger. Læs mere i <a href="/da/privacy-policy/">privatlivspolitikken</a>.',
    fit: 'Sikkerhed, der passer til dit arbejde',
    fitText: 'Sikkerhed skal understøtte arbejdet, ikke tvinge alle ind i den samme arbejdsgang. Vi kortlægger din arbejdsgang og de systemer, du allerede bruger, aftaler hvem der må hvad, og tester virkelige sager sammen med dig, før vi lover en integration.',
    fitCta: 'Fortæl os om dine kunder, dit fagområde og den arbejdsgang, du vil forbedre. <a href="/da/contact/">Tal med os om en tilpasset løsning →</a>',
  },
  sv: {
    crumb: 'Säkerhet och dataskydd', label: 'Förtroende och öppenhet', title: 'Säkerhet och dataskydd',
    lead: 'Dina data tillhör dig. Vi håller åtkomsten stängd, frågar en person innan något viktigt händer och skriver ned vad som gjordes. Så här fungerar det, på ett språk alla kan förstå.',
    jumps: 'På den här sidan', security: 'Säkerhet', privacy: 'Integritet',
    securityLead: 'Vi säger hellre nej än gissar. Inget är öppet förrän någon ger åtkomst, och viktiga ändringar väntar på att en person godkänner dem.',
    cards: [
      ['Stängt som standard', 'Ingen person, inget verktyg och ingen AI-assistent får åtkomst av sig själv. Åtkomsten är knuten till en namngiven uppgift och kan tas tillbaka.'],
      ['En person säger ja', 'Allt viktigt — att skicka, betala, radera eller ändra produktion — väntar på att en person godkänner just den åtgärden. Godkännandet kan inte återanvändas till något annat.'],
      ['Dina data förblir dina', 'Varje kunds data och loggar hålls åtskilda. En assistent som arbetar för en kund kan inte läsa en annan kunds data.'],
      ['Vi skriver ned det', 'Åtkomst, godkännanden och ändringar hamnar i en logg som inte kan ändras i det tysta. Om loggen inte kan skrivas sker åtgärden inte.'],
      ['Hemligheter förblir låsta', 'Lösenord och nycklar ligger i ett valv, inte i AI-modellen eller i koden. En uppgift får bara tidsbegränsad åtkomst efter en kontroll.'],
    ],
    assistants: 'AI-assistenter arbetar inom en gräns',
    assistantsText: 'Våra assistenter gör rutinarbete inom den åtkomst de har fått. De måste fråga innan något viktigt sker, och de kan aldrig ändra sin egen åtkomst, läsa hemligheter eller redigera loggen.',
    note: 'Inget system kan lova att stoppa varje angrepp. Vi arbetar för att begränsa hur långt ett misstag kan nå, och för att det ska kunna hittas och rättas efteråt.',
    privacyLead: 'Vi behandlar bara de data vi behöver för att driva systemet. Inte mer.',
    privacyCards: [
      ['Vad vi sparar', 'Arbetsflödeshändelser, vem som har åtkomst, godkännanden, loggposter och enkla prestandadata om assistenterna.'],
      ['Varför vi sparar det', 'För att driva systemet, hålla det säkert och göra det bättre. Vi säljer det inte.'],
      ['Vad vi lämnar utanför', 'Loggar använder id:n, tider och tekniska fingeravtryck i stället för lösenord eller rått innehåll. Hemligheter kommer aldrig in i AI-modellen.'],
      ['Dina rättigheter', 'Du kan fråga vad vi sparar om dig och be oss rätta eller radera det. Skriv till <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software följer GDPR. Vi behandlar data för ett tydligt syfte, håller oss till det som behövs och skyddar dem med tekniska och organisatoriska åtgärder. Läs mer i <a href="/sv/privacy-policy/">integritetspolicyn</a>.',
    fit: 'Säkerhet som passar ditt arbete',
    fitText: 'Säkerhet ska stödja arbetet, inte tvinga alla in i samma arbetsflöde. Vi kartlägger ditt arbetsflöde och de system du redan använder, kommer överens om vem som får göra vad och testar verkliga fall med dig innan vi lovar en integration.',
    fitCta: 'Berätta om dina kunder, ditt område och det arbetsflöde du vill förbättra. <a href="/sv/contact/">Prata med oss om en anpassad lösning →</a>',
  },
  nb: {
    crumb: 'Sikkerhet og personvern', label: 'Tillit og åpenhet', title: 'Sikkerhet og personvern',
    lead: 'Dataene dine tilhører deg. Vi holder tilgangen stengt, spør en person før noe viktig skjer, og skriver ned hva som ble gjort. Slik fungerer det, på et språk alle kan forstå.',
    jumps: 'På denne siden', security: 'Sikkerhet', privacy: 'Personvern',
    securityLead: 'Vi sier heller nei enn å gjette. Ingenting er åpent før noen gir tilgang, og viktige endringer venter på at en person godkjenner dem.',
    cards: [
      ['Stengt som standard', 'Ingen person, verktøy eller AI-assistent får tilgang av seg selv. Tilgangen er knyttet til en navngitt oppgave og kan tas tilbake.'],
      ['En person sier ja', 'Alt viktig — å sende, betale, slette eller endre produksjon — venter på at en person godkjenner akkurat den handlingen. Godkjenningen kan ikke brukes til noe annet.'],
      ['Dataene dine forblir dine', 'Hver kundes data og logger holdes atskilt. En assistent som arbeider for én kunde, kan ikke lese en annen kundes data.'],
      ['Vi skriver det ned', 'Tilgang, godkjenninger og endringer havner i en logg som ikke kan endres i det skjulte. Hvis loggen ikke kan skrives, skjer handlingen ikke.'],
      ['Hemmeligheter forblir låst', 'Passord og nøkler ligger i et hvelv, ikke i AI-modellen eller i koden. En oppgave får bare tidsbegrenset tilgang etter en sjekk.'],
    ],
    assistants: 'AI-assistenter arbeider innenfor en grense',
    assistantsText: 'Assistentene våre gjør rutinearbeid innenfor den tilgangen de har fått. De må spørre før noe viktig skjer, og de kan aldri endre sin egen tilgang, lese hemmeligheter eller redigere loggen.',
    note: 'Intet system kan love å stoppe alle angrep. Vi arbeider for å begrense hvor langt en feil kan nå, og for at den kan finnes og rettes etterpå.',
    privacyLead: 'Vi behandler bare de dataene vi trenger for å drive systemet. Ikke mer.',
    privacyCards: [
      ['Hva vi lagrer', 'Arbeidsflythendelser, hvem som har tilgang, godkjenninger, loggoppføringer og enkle ytelsesdata om assistentene.'],
      ['Hvorfor vi lagrer det', 'For å drive systemet, holde det sikkert og gjøre det bedre. Vi selger det ikke.'],
      ['Hva vi lar være', 'Logger bruker id-er, tidspunkter og tekniske fingeravtrykk i stedet for passord eller rått innhold. Hemmeligheter kommer aldri inn i AI-modellen.'],
      ['Dine rettigheter', 'Du kan spørre hva vi lagrer om deg, og be oss rette eller slette det. Skriv til <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software følger GDPR. Vi behandler data med et klart formål, holder oss til det som trengs, og beskytter dem med tekniske og organisatoriske tiltak. Les mer i <a href="/nb/privacy-policy/">personvernerklæringen</a>.',
    fit: 'Sikkerhet som passer arbeidet ditt',
    fitText: 'Sikkerhet skal støtte arbeidet, ikke tvinge alle inn i samme arbeidsflyt. Vi kartlegger arbeidsflyten din og systemene du allerede bruker, blir enige om hvem som får gjøre hva, og tester virkelige saker sammen med deg før vi lover en integrasjon.',
    fitCta: 'Fortell oss om kundene dine, fagområdet ditt og arbeidsflyten du vil forbedre. <a href="/nb/contact/">Snakk med oss om en tilpasset løsning →</a>',
  },
  de: {
    crumb: 'Sicherheit und Datenschutz', label: 'Vertrauen und Transparenz', title: 'Sicherheit und Datenschutz',
    lead: 'Ihre Daten gehören Ihnen. Wir halten den Zugang geschlossen, fragen eine Person, bevor etwas Wichtiges geschieht, und schreiben auf, was getan wurde. So funktioniert es, in klarer Sprache.',
    jumps: 'Auf dieser Seite', security: 'Sicherheit', privacy: 'Datenschutz',
    securityLead: 'Wir sagen lieber nein, als zu raten. Nichts ist offen, bis jemand Zugang gibt, und wichtige Änderungen warten darauf, dass eine Person sie genehmigt.',
    cards: [
      ['Standardmäßig geschlossen', 'Keine Person, kein Werkzeug und kein KI-Assistent erhält Zugang von selbst. Der Zugang ist an eine benannte Aufgabe gebunden und kann zurückgenommen werden.'],
      ['Eine Person sagt ja', 'Alles Wichtige — senden, zahlen, löschen oder die Produktion ändern — wartet darauf, dass eine Person genau diese Handlung genehmigt. Die Genehmigung kann nicht für etwas anderes wiederverwendet werden.'],
      ['Ihre Daten bleiben Ihre', 'Die Daten und Protokolle jedes Kunden bleiben getrennt. Ein Assistent, der für einen Kunden arbeitet, kann die Daten eines anderen Kunden nicht lesen.'],
      ['Wir schreiben es auf', 'Zugang, Genehmigungen und Änderungen gehen in ein Protokoll, das nicht still geändert werden kann. Wenn das Protokoll nicht geschrieben werden kann, geschieht die Handlung nicht.'],
      ['Geheimnisse bleiben verschlossen', 'Passwörter und Schlüssel liegen in einem Tresor, nicht im KI-Modell oder im Code. Eine Aufgabe erhält erst nach einer Prüfung zeitlich begrenzten Zugang.'],
    ],
    assistants: 'KI-Assistenten arbeiten innerhalb einer Grenze',
    assistantsText: 'Unsere Assistenten erledigen Routinearbeit innerhalb des Zugangs, den sie erhalten haben. Sie müssen fragen, bevor etwas Wichtiges geschieht, und sie können niemals ihren eigenen Zugang ändern, Geheimnisse lesen oder das Protokoll bearbeiten.',
    note: 'Kein System kann versprechen, jeden Angriff zu stoppen. Wir arbeiten daran, zu begrenzen, wie weit ein Fehler reichen kann, und dafür zu sorgen, dass er danach gefunden und behoben werden kann.',
    privacyLead: 'Wir verarbeiten nur die Daten, die wir brauchen, um das System zu betreiben. Nicht mehr.',
    privacyCards: [
      ['Was wir speichern', 'Ablaufereignisse, wer Zugang hat, Genehmigungen, Protokolleinträge und einfache Leistungsdaten zu den Assistenten.'],
      ['Warum wir es speichern', 'Um das System zu betreiben, es sicher zu halten und es zu verbessern. Wir verkaufen es nicht.'],
      ['Was wir weglassen', 'Protokolle verwenden Kennungen, Zeiten und technische Fingerabdrücke statt Passwörtern oder Rohinhalt. Geheimnisse gelangen nie in das KI-Modell.'],
      ['Ihre Rechte', 'Sie können fragen, was wir über Sie speichern, und uns bitten, es zu berichtigen oder zu löschen. Schreiben Sie an <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software folgt der DSGVO. Wir verarbeiten Daten für einen klaren Zweck, beschränken uns auf das Nötige und schützen sie mit technischen und organisatorischen Maßnahmen. Mehr dazu in <a href="/de/privacy-policy/">der Datenschutzerklärung</a>.',
    fit: 'Sicherheit, die zu Ihrer Arbeit passt',
    fitText: 'Sicherheit soll die Arbeit unterstützen, nicht alle in denselben Ablauf zwingen. Wir erfassen Ihren Ablauf und die Systeme, die Sie bereits nutzen, vereinbaren, wer was tun darf, und testen echte Fälle mit Ihnen, bevor wir eine Integration zusagen.',
    fitCta: 'Erzählen Sie uns von Ihren Kunden, Ihrem Fachgebiet und dem Ablauf, den Sie verbessern möchten. <a href="/de/contact/">Sprechen Sie mit uns über eine passende Lösung →</a>',
  },
  fi: {
    crumb: 'Tietoturva ja tietosuoja', label: 'Luottamus ja läpinäkyvyys', title: 'Tietoturva ja tietosuoja',
    lead: 'Tietosi kuuluvat sinulle. Pidämme pääsyn suljettuna, kysymme henkilöltä ennen kuin mitään tärkeää tapahtuu ja kirjaamme, mitä tehtiin. Näin se toimii, selkeällä kielellä.',
    jumps: 'Tällä sivulla', security: 'Tietoturva', privacy: 'Tietosuoja',
    securityLead: 'Sanomme mieluummin ei kuin arvaamme. Mikään ei ole auki, ennen kuin joku antaa pääsyn, ja tärkeät muutokset odottavat, että henkilö hyväksyy ne.',
    cards: [
      ['Suljettu oletuksena', 'Kukaan henkilö, työkalu tai tekoälyavustaja ei saa pääsyä itsestään. Pääsy on sidottu nimettyyn tehtävään, ja sen voi perua.'],
      ['Henkilö sanoo kyllä', 'Kaikki tärkeä — lähettäminen, maksaminen, poistaminen tai tuotannon muuttaminen — odottaa, että henkilö hyväksyy juuri sen toimen. Hyväksyntää ei voi käyttää uudelleen johonkin muuhun.'],
      ['Tietosi pysyvät sinun', 'Kunkin asiakkaan tiedot ja lokit pidetään erillään. Yhdelle asiakkaalle työskentelevä avustaja ei voi lukea toisen asiakkaan tietoja.'],
      ['Kirjaamme sen', 'Pääsy, hyväksynnät ja muutokset menevät lokiin, jota ei voi muuttaa huomaamatta. Jos lokia ei voi kirjoittaa, toimea ei tehdä.'],
      ['Salaisuudet pysyvät lukittuina', 'Salasanat ja avaimet ovat holvissa, eivät tekoälymallissa tai koodissa. Tehtävä saa vain määräaikaisen pääsyn tarkistuksen jälkeen.'],
    ],
    assistants: 'Tekoälyavustajat toimivat rajan sisällä',
    assistantsText: 'Avustajamme tekevät rutiinityötä saamansa pääsyn rajoissa. Niiden on kysyttävä ennen kuin mitään tärkeää tapahtuu, eivätkä ne voi koskaan muuttaa omaa pääsyään, lukea salaisuuksia tai muokata lokia.',
    note: 'Mikään järjestelmä ei voi luvata pysäyttää jokaista hyökkäystä. Pyrimme rajoittamaan, kuinka pitkälle virhe voi ulottua, ja varmistamaan, että se voidaan löytää ja korjata jälkeenpäin.',
    privacyLead: 'Käsittelemme vain niitä tietoja, joita tarvitsemme järjestelmän käyttämiseen. Emme enempää.',
    privacyCards: [
      ['Mitä tallennamme', 'Työnkulun tapahtumat, kenellä on pääsy, hyväksynnät, lokimerkinnät ja yksinkertaiset suorituskykytiedot avustajista.'],
      ['Miksi tallennamme ne', 'Jotta voimme käyttää järjestelmää, pitää sen turvallisena ja parantaa sitä. Emme myy niitä.'],
      ['Mitä jätämme pois', 'Lokit käyttävät tunnisteita, aikoja ja teknisiä sormenjälkiä salasanojen tai raakasisällön sijaan. Salaisuudet eivät koskaan päädy tekoälymalliin.'],
      ['Oikeutesi', 'Voit kysyä, mitä tallennamme sinusta, ja pyytää meitä oikaisemaan tai poistamaan sen. Kirjoita osoitteeseen <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software noudattaa GDPR:ää. Käsittelemme tietoja selkeää tarkoitusta varten, rajoitumme tarpeelliseen ja suojaamme ne teknisillä ja organisatorisilla toimilla. Lue lisää <a href="/fi/privacy-policy/">tietosuojakäytännöstä</a>.',
    fit: 'Tietoturva, joka sopii työhösi',
    fitText: 'Tietoturvan tulee tukea työtä, ei pakottaa kaikkia samaan työnkulkuun. Kartoitamme työnkulkusi ja järjestelmät, joita jo käytät, sovimme kuka saa tehdä mitä, ja testaamme todellisia tapauksia kanssasi ennen kuin lupaamme integraation.',
    fitCta: 'Kerro asiakkaistasi, alastasi ja työnkulusta, jota haluat parantaa. <a href="/fi/contact/">Keskustele kanssamme räätälöidystä ratkaisusta →</a>',
  },
  nl: {
    crumb: 'Beveiliging en privacy', label: 'Vertrouwen en transparantie', title: 'Beveiliging en privacy',
    lead: 'Je gegevens zijn van jou. We houden de toegang gesloten, vragen een persoon voordat er iets belangrijks gebeurt, en schrijven op wat er is gedaan. Zo werkt het, in gewone taal.',
    jumps: 'Op deze pagina', security: 'Beveiliging', privacy: 'Privacy',
    securityLead: 'We zeggen liever nee dan te gissen. Niets is open tot iemand toegang geeft, en belangrijke wijzigingen wachten tot een persoon ze goedkeurt.',
    cards: [
      ['Standaard gesloten', 'Geen persoon, hulpmiddel of AI-assistent krijgt vanzelf toegang. Toegang is gekoppeld aan een genoemde taak en kan worden ingetrokken.'],
      ['Een persoon zegt ja', 'Alles wat belangrijk is — versturen, betalen, wissen of productie wijzigen — wacht tot een persoon precies die handeling goedkeurt. De goedkeuring kan niet voor iets anders worden hergebruikt.'],
      ['Je gegevens blijven van jou', 'De gegevens en logboeken van elke klant blijven gescheiden. Een assistent die voor één klant werkt, kan de gegevens van een andere klant niet lezen.'],
      ['We schrijven het op', 'Toegang, goedkeuringen en wijzigingen gaan naar een logboek dat niet stilletjes kan worden aangepast. Als het logboek niet kan worden geschreven, gebeurt de handeling niet.'],
      ['Geheimen blijven op slot', 'Wachtwoorden en sleutels liggen in een kluis, niet in het AI-model of in de code. Een taak krijgt pas na een controle tijdelijke toegang.'],
    ],
    assistants: 'AI-assistenten werken binnen een grens',
    assistantsText: 'Onze assistenten doen routinewerk binnen de toegang die ze hebben gekregen. Ze moeten vragen voordat er iets belangrijks gebeurt, en ze kunnen nooit hun eigen toegang wijzigen, geheimen lezen of het logboek bewerken.',
    note: 'Geen enkel systeem kan beloven elke aanval te stoppen. We werken eraan om te beperken hoe ver een fout kan reiken, en om ervoor te zorgen dat die daarna kan worden gevonden en hersteld.',
    privacyLead: 'We verwerken alleen de gegevens die we nodig hebben om het systeem te laten werken. Niet meer.',
    privacyCards: [
      ['Wat we bewaren', 'Werkstroomgebeurtenissen, wie toegang heeft, goedkeuringen, logboekregels en eenvoudige prestatiegegevens over de assistenten.'],
      ['Waarom we het bewaren', 'Om het systeem te laten werken, het veilig te houden en het te verbeteren. We verkopen het niet.'],
      ['Wat we weglaten', 'Logboeken gebruiken id’s, tijden en technische vingerafdrukken in plaats van wachtwoorden of ruwe inhoud. Geheimen komen nooit in het AI-model.'],
      ['Je rechten', 'Je kunt vragen wat we over je bewaren, en ons vragen het te corrigeren of te wissen. Schrijf naar <a href="mailto:wp@mrsoftware.dk">wp@mrsoftware.dk</a>.'],
    ],
    gdpr: 'MR Software volgt de AVG. We verwerken gegevens voor een duidelijk doel, beperken ons tot wat nodig is en beschermen ze met technische en organisatorische maatregelen. Lees meer in <a href="/nl/privacy-policy/">het privacybeleid</a>.',
    fit: 'Beveiliging die bij je werk past',
    fitText: 'Beveiliging moet het werk ondersteunen, niet iedereen in dezelfde werkstroom dwingen. We brengen je werkstroom en de systemen die je al gebruikt in kaart, spreken af wie wat mag doen, en testen echte gevallen met je voordat we een integratie beloven.',
    fitCta: 'Vertel ons over je klanten, je vakgebied en de werkstroom die je wilt verbeteren. <a href="/nl/contact/">Praat met ons over een oplossing op maat →</a>',
  },
};

const cards = items => `<div class="grid">
        ${items.map(([title, text]) => `<div class="card">
          <h3>${title}</h3>
          <p>${text}</p>
        </div>`).join('\n        ')}
      </div>`;

export function securityMain(locale, homeLabel) {
  const t = pages[locale];
  if (!t) throw new Error('Unsupported security language');
  const home = localeHome(locale);
  return `<main id="main">
    <div class="page-hero on-dark">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${home}">${homeLabel}</a> · ${t.crumb}</p>
      <p class="label">${t.label}</p>
      <h1>${t.title}</h1>
      <p class="lead">${t.lead}</p>
      </div>
    </div>
    <div class="page-body page-width">
    <nav class="page-jumps" aria-label="${t.jumps}">
      <a href="#security">${t.security}</a>
      <a href="#privacy">${t.privacy}</a>
    </nav>

    <section id="security" data-mr-delight="reveal">
      <h2>${t.security}</h2>
      <p>${t.securityLead}</p>
      ${cards(t.cards)}
      <h3>${t.assistants}</h3>
      <p>${t.assistantsText}</p>
      <div class="note ok">${t.note}</div>
    </section>

    <section id="privacy" data-mr-delight="reveal">
      <h2>${t.privacy}</h2>
      <p>${t.privacyLead}</p>
      ${cards(t.privacyCards)}
      <p>${t.gdpr}</p>
    </section>

    <section data-mr-delight="reveal">
      <h2>${t.fit}</h2>
      <p>${t.fitText}</p>
      <p>${t.fitCta}</p>
    </section>
    </div>
  </main>`;
}
