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
  // js/consent.js tells the Meta Pixel which product it was about, if the visitor allowed it. No details go along.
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
