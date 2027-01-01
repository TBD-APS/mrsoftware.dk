import { localeFolder, localeHome, publicLocales } from './azure-locales.mjs';
import { agentProductIds, breadcrumbs, contact, origin, page, productNames } from './azure-minimum-pages.mjs';
import { copy, privacyCopy } from './azure-site-copy.mjs';

// The contact page: one form that js/contact.js sends to Saley, our own sales system. A link can choose the product,
// as in /contact/?product=shippy. Without JavaScript the form is hidden and the email address stays.
const text = {
  en: {
    title: 'Write to us', lead: 'Tell us what you want under control. We reply by email.',
    description: 'Write to MR Software about Tradey, Producey, Shippy or Roady. Tell us what you want under control, and we reply by email.',
    product: 'What is it about?', unsure: 'Not sure yet', name: 'Your name', company: 'Company', email: 'Email',
    message: 'What do you want to improve?', optional: '(optional)', send: 'Send',
    privacy: 'We use this to answer you.', policy: 'Read how', website: 'Leave this field empty',
    script: 'The form needs JavaScript. Write to us by email instead:',
    done: 'Thank you. We have your message.', reply: 'We reply to', reference: 'Your reference is',
  },
  da: {
    title: 'Skriv til os', lead: 'Fortæl os, hvad I vil have styr på. Vi svarer på e-mail.',
    description: 'Skriv til MR Software om Tradey, Producey, Shippy eller Roady. Fortæl os, hvad I vil have styr på, så svarer vi på e-mail.',
    product: 'Hvad handler det om?', unsure: 'Ved ikke endnu', name: 'Dit navn', company: 'Virksomhed', email: 'E-mail',
    message: 'Hvad vil I gerne forbedre?', optional: '(valgfrit)', send: 'Send',
    privacy: 'Vi bruger det til at svare dig.', policy: 'Læs hvordan', website: 'Lad feltet være tomt',
    script: 'Formularen kræver JavaScript. Skriv til os på e-mail i stedet:',
    done: 'Tak. Vi har fået din besked.', reply: 'Vi svarer til', reference: 'Din reference er',
  },
  sv: {
    title: 'Skriv till oss', lead: 'Berätta vad ni vill ha kontroll över. Vi svarar via e-post.',
    description: 'Skriv till MR Software om Tradey, Producey, Shippy eller Roady. Berätta vad ni vill ha kontroll över, så svarar vi via e-post.',
    product: 'Vad gäller det?', unsure: 'Vet inte än', name: 'Ditt namn', company: 'Företag', email: 'E-post',
    message: 'Vad vill ni förbättra?', optional: '(valfritt)', send: 'Skicka',
    privacy: 'Vi använder det för att svara dig.', policy: 'Läs hur', website: 'Lämna fältet tomt',
    script: 'Formuläret kräver JavaScript. Mejla oss i stället:',
    done: 'Tack. Vi har fått ditt meddelande.', reply: 'Vi svarar till', reference: 'Din referens är',
  },
  nb: {
    title: 'Skriv til oss', lead: 'Fortell oss hva dere vil ha kontroll på. Vi svarer på e-post.',
    description: 'Skriv til MR Software om Tradey, Producey, Shippy eller Roady. Fortell oss hva dere vil ha kontroll på, så svarer vi på e-post.',
    product: 'Hva gjelder det?', unsure: 'Vet ikke ennå', name: 'Navnet ditt', company: 'Bedrift', email: 'E-post',
    message: 'Hva vil dere forbedre?', optional: '(valgfritt)', send: 'Send',
    privacy: 'Vi bruker det til å svare deg.', policy: 'Les hvordan', website: 'La feltet stå tomt',
    script: 'Skjemaet krever JavaScript. Send oss en e-post i stedet:',
    done: 'Takk. Vi har fått meldingen din.', reply: 'Vi svarer til', reference: 'Referansen din er',
  },
  de: {
    title: 'Schreiben Sie uns', lead: 'Sagen Sie uns, was Sie im Griff haben möchten. Wir antworten per E-Mail.',
    description: 'Schreiben Sie MR Software zu Tradey, Producey, Shippy oder Roady. Sagen Sie uns, was Sie im Griff haben möchten. Wir antworten per E-Mail.',
    product: 'Worum geht es?', unsure: 'Weiß ich noch nicht', name: 'Ihr Name', company: 'Unternehmen', email: 'E-Mail',
    message: 'Was möchten Sie verbessern?', optional: '(optional)', send: 'Senden',
    privacy: 'Wir verwenden Ihre Angaben, um Ihnen zu antworten.', policy: 'Mehr dazu', website: 'Dieses Feld leer lassen',
    script: 'Das Formular braucht JavaScript. Schreiben Sie uns stattdessen eine E-Mail:',
    done: 'Danke. Wir haben Ihre Nachricht erhalten.', reply: 'Wir antworten an', reference: 'Ihre Referenz ist',
  },
  fi: {
    title: 'Kirjoita meille', lead: 'Kerro, mitä haluat saada hallintaan. Vastaamme sähköpostilla.',
    description: 'Kirjoita MR Softwarelle Tradeysta, Produceysta, Shippystä tai Roadysta. Kerro, mitä haluat saada hallintaan, niin vastaamme sähköpostilla.',
    product: 'Mitä asia koskee?', unsure: 'En tiedä vielä', name: 'Nimesi', company: 'Yritys', email: 'Sähköposti',
    message: 'Mitä haluat parantaa?', optional: '(valinnainen)', send: 'Lähetä',
    privacy: 'Käytämme tietoja vastataksemme sinulle.', policy: 'Lue, miten', website: 'Jätä tämä kenttä tyhjäksi',
    script: 'Lomake vaatii JavaScriptin. Lähetä meille sen sijaan sähköpostia:',
    done: 'Kiitos. Olemme saaneet viestisi.', reply: 'Vastaamme osoitteeseen', reference: 'Viitteesi on',
  },
  nl: {
    title: 'Schrijf ons', lead: 'Vertel ons wat je onder controle wilt hebben. We antwoorden per e-mail.',
    description: 'Schrijf MR Software over Tradey, Producey, Shippy of Roady. Vertel ons wat je onder controle wilt hebben. We antwoorden per e-mail.',
    product: 'Waar gaat het over?', unsure: 'Weet ik nog niet', name: 'Je naam', company: 'Bedrijf', email: 'E-mail',
    message: 'Wat wil je verbeteren?', optional: '(optioneel)', send: 'Verstuur',
    privacy: 'We gebruiken dit om je te antwoorden.', policy: 'Lees hoe', website: 'Laat dit veld leeg',
    script: 'Het formulier heeft JavaScript nodig. Mail ons in plaats daarvan:',
    done: 'Bedankt. We hebben je bericht ontvangen.', reply: 'We antwoorden aan', reference: 'Je referentie is',
  },
};
const mail = `<a href="mailto:${contact}">${contact}</a>`;

export function renderAzureContactPage(locale, { openAi } = {}) {
  const t = text[locale];
  const home = localeHome(locale);
  const main = `<main id="main">
    <div class="page-hero on-dark minimum-product minimum-enquiry-top">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${home}">${privacyCopy[locale].home}</a> · ${t.title}</p>
      <h1>${t.title}</h1>
      <p class="lead">${t.lead}</p>
      </div>
    </div>
    <div class="page-body page-width minimum-enquiry">
    <form id="enquiry" class="book-demo-form" method="post" novalidate>
      <label>${t.product}
        <select name="product">
          <option value="">${t.unsure}</option>
          ${agentProductIds.map(id => `<option value="${id}">${productNames[id]}</option>`).join('')}
        </select>
      </label>
      <label>${t.name}<input name="name" maxlength="100" required autocomplete="name"></label>
      <label>${t.company}<input name="company" maxlength="200" required autocomplete="organization"></label>
      <label>${t.email}<input name="email" type="email" maxlength="254" required autocomplete="email"></label>
      <label><span>${t.message} ${t.optional}</span><textarea name="message" rows="4" maxlength="3900"></textarea></label>
      <p class="book-demo-honeypot" aria-hidden="true"><label>${t.website}<input name="website" tabindex="-1" autocomplete="off"></label></p>
      <p id="enquiry-status" class="book-demo-result" role="status" tabindex="-1" hidden></p>
      <p class="minimum-enquiry-send"><button class="button button-primary" data-kind="action" data-mr-delight="press" type="submit" disabled>${t.send}</button>
        <span data-email>${copy[locale].orEmail} ${mail}</span></p>
      <p>${t.privacy} <a href="${home}privacy-policy/#form">${t.policy}</a></p>
    </form>
    <noscript><p data-email>${t.script} ${mail}</p></noscript>
    <section id="enquiry-done" tabindex="-1" aria-labelledby="enquiry-done-title" hidden>
      <h2 id="enquiry-done-title">${t.done}</h2>
      <p>${t.reply} <strong data-enquiry="email"></strong>. ${t.reference} <strong data-enquiry="reference"></strong>.</p>
      <p><a class="button button-primary" data-kind="nav" href="${home}">${copy[locale].home}</a></p>
    </section>
    </div>
  </main>`;
  return page(locale, 'contact', t.title, main, {
    script: 'contact.js', openAi, description: t.description, jsonLd: [breadcrumbs(locale, t.title, origin + home + 'contact/')],
  });
}

export const renderAzureContactPages = options => new Map(publicLocales.map(locale =>
  [localeFolder(locale) + 'contact/index.html', renderAzureContactPage(locale, options)]));
