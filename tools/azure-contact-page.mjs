import { agentProductIds, breadcrumbs, contact, origin, page, productNames } from './azure-minimum-pages.mjs';

// The contact page: one form that js/contact.js sends to Saley, our own sales system. A link can choose the product,
// as in /contact/?product=shippy. Without JavaScript the form is hidden and the email address stays.
const text = {
  en: {
    home: 'Home', title: 'Write to us', lead: 'Tell us what you want under control. We reply by email.',
    description: 'Write to MR Software about Tradey, Producey, Shippy or Roady. Tell us what you want under control, and we reply by email.',
    product: 'What is it about?', unsure: 'Not sure yet', name: 'Your name', company: 'Company', email: 'Email',
    message: 'What do you want to improve?', optional: '(optional)', send: 'Send',
    or: 'or write to', privacy: 'We use this to answer you.', policy: 'Read how', website: 'Leave this field empty',
    script: 'The form needs JavaScript. Write to us by email instead:',
    done: 'Thank you. We have your message.', reply: 'We reply to', reference: 'Your reference is', back: 'Go to the front page',
  },
  da: {
    home: 'Forside', title: 'Skriv til os', lead: 'Fortæl os, hvad I vil have styr på. Vi svarer på e-mail.',
    description: 'Skriv til MR Software om Tradey, Producey, Shippy eller Roady. Fortæl os, hvad I vil have styr på, så svarer vi på e-mail.',
    product: 'Hvad handler det om?', unsure: 'Ved ikke endnu', name: 'Dit navn', company: 'Virksomhed', email: 'E-mail',
    message: 'Hvad vil I gerne forbedre?', optional: '(valgfrit)', send: 'Send',
    or: 'eller skriv til', privacy: 'Vi bruger det til at svare dig.', policy: 'Læs hvordan', website: 'Lad feltet være tomt',
    script: 'Formularen kræver JavaScript. Skriv til os på e-mail i stedet:',
    done: 'Tak. Vi har fået din besked.', reply: 'Vi svarer til', reference: 'Din reference er', back: 'Gå til forsiden',
  },
};
const mail = `<a href="mailto:${contact}">${contact}</a>`;

export function renderAzureContactPage(locale) {
  const t = text[locale];
  const home = locale === 'da' ? '/da/' : '/';
  const main = `<main id="main">
    <div class="page-hero on-dark minimum-product minimum-enquiry-top">
      <div class="page-width">
      <p class="breadcrumbs"><a href="${home}">${t.home}</a> · ${t.title}</p>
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
      <p class="minimum-enquiry-send"><button class="button button-primary" data-kind="action" type="submit" disabled>${t.send}</button>
        <span data-email>${t.or} ${mail}</span></p>
      <p>${t.privacy} <a href="${home}privacy-policy/#form">${t.policy}</a></p>
    </form>
    <noscript><p data-email>${t.script} ${mail}</p></noscript>
    <section id="enquiry-done" tabindex="-1" aria-labelledby="enquiry-done-title" hidden>
      <h2 id="enquiry-done-title">${t.done}</h2>
      <p>${t.reply} <strong data-enquiry="email"></strong>. ${t.reference} <strong data-enquiry="reference"></strong>.</p>
      <p><a class="button button-primary" data-kind="nav" href="${home}">${t.back}</a></p>
    </section>
    </div>
  </main>`;
  return page(locale, 'contact', t.title, main, {
    script: 'contact.js', description: t.description, jsonLd: [breadcrumbs(locale, t.title, origin + home + 'contact/')],
  });
}

export const renderAzureContactPages = () => new Map(Object.keys(text).map(locale =>
  [(locale === 'da' ? 'da/' : '') + 'contact/index.html', renderAzureContactPage(locale)]));
