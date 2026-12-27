// The contact form: sends the enquiry to Saley, our own sales system, and shows a receipt. Nothing the visitor writes
// leaves the page before Send, and nothing is kept in the browser. Each way out of sending ends the busy state.
const endpoint = 'https://saley.mrsoftware.dk/api/enquiries';
// Saley sleeps when nobody uses it, and can take most of a minute to wake.
const patience = 60_000;
const text = {
  en: {
    missing: 'Fill in your name, company and email.', email: 'Check the email address.', sending: 'Sending…',
    slow: 'Still sending. It can take up to a minute.',
    limited: 'Too many messages came from your network. Try again in an hour, or write to us by email.',
    refused: 'The message was not sent. Check what you wrote and send again, or write to us by email.',
    failed: 'We could not confirm that the message arrived. Send it again, or write to us by email. We only get it once.',
  },
  da: {
    missing: 'Udfyld navn, virksomhed og e-mail.', email: 'Tjek e-mailadressen.', sending: 'Sender…',
    slow: 'Sender stadig. Det kan tage op til et minut.',
    limited: 'Der er kommet for mange beskeder fra dit netværk. Prøv igen om en time, eller skriv til os på e-mail.',
    refused: 'Beskeden blev ikke sendt. Tjek det, du har skrevet, og send igen, eller skriv til os på e-mail.',
    failed: 'Vi kunne ikke bekræfte, at beskeden kom frem. Send den igen, eller skriv til os på e-mail. Vi får den kun én gang.',
  },
  sv: {
    missing: 'Fyll i namn, företag och e-post.', email: 'Kontrollera e-postadressen.', sending: 'Skickar…',
    slow: 'Skickar fortfarande. Det kan ta upp till en minut.',
    limited: 'Det har kommit för många meddelanden från ditt nätverk. Försök igen om en timme, eller mejla oss.',
    refused: 'Meddelandet skickades inte. Kontrollera det du har skrivit och skicka igen, eller mejla oss.',
    failed: 'Vi kunde inte bekräfta att meddelandet kom fram. Skicka det igen, eller mejla oss. Vi får det bara en gång.',
  },
  nb: {
    missing: 'Fyll inn navn, bedrift og e-post.', email: 'Sjekk e-postadressen.', sending: 'Sender…',
    slow: 'Sender fortsatt. Det kan ta opptil ett minutt.',
    limited: 'Det har kommet for mange meldinger fra nettverket ditt. Prøv igjen om en time, eller send oss en e-post.',
    refused: 'Meldingen ble ikke sendt. Sjekk det du har skrevet, og send igjen, eller send oss en e-post.',
    failed: 'Vi kunne ikke bekrefte at meldingen kom frem. Send den igjen, eller send oss en e-post. Vi får den bare én gang.',
  },
  de: {
    missing: 'Geben Sie Name, Unternehmen und E-Mail-Adresse ein.', email: 'Prüfen Sie die E-Mail-Adresse.', sending: 'Wird gesendet…',
    slow: 'Wird noch gesendet. Das kann bis zu einer Minute dauern.',
    limited: 'Aus Ihrem Netzwerk kamen zu viele Nachrichten. Versuchen Sie es in einer Stunde erneut, oder schreiben Sie uns eine E-Mail.',
    refused: 'Die Nachricht wurde nicht gesendet. Prüfen Sie Ihre Angaben und senden Sie sie erneut, oder schreiben Sie uns eine E-Mail.',
    failed: 'Wir konnten nicht bestätigen, dass die Nachricht angekommen ist. Senden Sie sie erneut, oder schreiben Sie uns eine E-Mail. Wir erhalten sie nur einmal.',
  },
  fi: {
    missing: 'Täytä nimi, yritys ja sähköposti.', email: 'Tarkista sähköpostiosoite.', sending: 'Lähetetään…',
    slow: 'Lähetetään yhä. Se voi kestää jopa minuutin.',
    limited: 'Verkostasi on tullut liian monta viestiä. Yritä uudelleen tunnin kuluttua tai lähetä meille sähköpostia.',
    refused: 'Viestiä ei lähetetty. Tarkista kirjoittamasi ja lähetä uudelleen tai lähetä meille sähköpostia.',
    failed: 'Emme voineet vahvistaa, että viesti tuli perille. Lähetä se uudelleen tai lähetä meille sähköpostia. Saamme sen vain kerran.',
  },
  nl: {
    missing: 'Vul je naam, bedrijf en e-mailadres in.', email: 'Controleer het e-mailadres.', sending: 'Bezig met versturen…',
    slow: 'Nog bezig met versturen. Het kan een minuut duren.',
    limited: 'Er kwamen te veel berichten van jouw netwerk. Probeer het over een uur opnieuw, of mail ons.',
    refused: 'Het bericht is niet verstuurd. Controleer wat je hebt geschreven en verstuur het opnieuw, of mail ons.',
    failed: 'We konden niet bevestigen dat het bericht is aangekomen. Verstuur het opnieuw, of mail ons. We krijgen het maar één keer.',
  },
}[document.documentElement.lang];

// Saley's own names for our products. It has no name for the others yet, so they go first in the message.
const saleyProducts = ['tradey', 'shippy'];
const form = document.getElementById('enquiry');
const status = document.getElementById('enquiry-status');
const done = document.getElementById('enquiry-done');
const button = form.querySelector('button[type="submit"]');
const product = form.elements.product;
// The same details keep the same id, so sending again after a lost answer does not make a second enquiry.
let attempt;

function say(message) {
  status.textContent = message;
  status.hidden = !message;
}

function enquiry() {
  const value = name => form.elements[name].value.trim();
  const known = saleyProducts.includes(product.value);
  const about = product.value && !known ? 'Product: ' + product.selectedOptions[0].text : '';
  return {
    company: value('company'), name: value('name'), email: value('email'),
    product: known ? product.value : 'other', packageId: null,
    message: [about, value('message')].filter(Boolean).join('\n\n'), website: form.elements.website.value,
  };
}

// Marks the fields that need attention and goes to the first one.
function complete() {
  const wrong = [...form.elements].filter(field => field.willValidate && (!field.checkValidity() || (field.required && !field.value.trim())));
  for (const field of form.querySelectorAll('[required]')) {
    if (wrong.includes(field)) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
  if (!wrong.length) return true;
  say(wrong.every(field => field.type === 'email' && field.value.trim()) ? text.email : text.missing);
  wrong[0].focus();
  return false;
}

async function send(details) {
  const fingerprint = JSON.stringify(details);
  if (attempt?.fingerprint !== fingerprint) attempt = { fingerprint, requestId: crypto.randomUUID() };
  const response = await fetch(endpoint, {
    method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(patience),
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
    body: JSON.stringify({ requestId: attempt.requestId, ...details }),
  });
  if (response.status === 429) return { problem: text.limited };
  if (response.status === 400) return { problem: text.refused };
  const receipt = await response.json();
  return response.ok && receipt.received === true ? { reference: receipt.reference } : { problem: text.failed };
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (form.getAttribute('aria-busy') === 'true' || !complete()) return;
  // Kept from the press on Send, because the visitor can choose another product while it is sending.
  const details = enquiry(), about = product.value ? product.selectedOptions[0].text : '';
  form.setAttribute('aria-busy', 'true');
  button.disabled = true;
  say(text.sending);
  const slow = setTimeout(say, 5000, text.slow);
  let result;
  try {
    result = await send(details);
  } catch {
    result = { problem: text.failed };
  } finally {
    clearTimeout(slow);
    form.removeAttribute('aria-busy');
    button.disabled = false;
  }
  if (result.problem) {
    say(result.problem);
    status.focus();
    return;
  }
  done.querySelector('[data-enquiry="email"]').textContent = details.email;
  done.querySelector('[data-enquiry="reference"]').textContent = result.reference;
  // js/consent.js tells the ad tags that a form was sent, and Meta which product it was about, if the visitor allowed
  // it. No details go along.
  document.dispatchEvent(new CustomEvent('enquiry-sent', { detail: about }));
  form.reset();
  form.hidden = true;
  done.hidden = false;
  done.focus();
});

// Wakes Saley when the visitor starts on the form. The request carries nothing they wrote.
form.addEventListener('focusin', () => {
  fetch(endpoint, { credentials: 'omit', signal: AbortSignal.timeout(patience) }).catch(() => { /* Send says so if it fails. */ });
}, { once: true });

const asked = new URLSearchParams(location.search).get('product');
if ([...product.options].some(option => option.value === asked)) product.value = asked;
button.disabled = false;
