import { confirm } from '/js/delight/index.js';

const endpoint = 'https://demos.mrsoftware.dk/api/enquiries';
const form = document.querySelector('#book-demo-form');
const result = document.querySelector('#book-demo-result');
const danish = document.documentElement.lang === 'da';
const labels = window.MR_SOFTWARE_TRANSLATIONS || {};
const translate = message => danish ? labels[message] ?? message : message;
const sending = 'Sending your request…';
const rateLimited = 'Too many requests have been sent from this network. Please try again in an hour, or email us.';
const retry = 'We could not confirm your request. Please try again with the same details, or email us. A retry does not create a second request.';
const unconfirmed = 'We could not confirm your request. Please try again, or email us.';
const received = 'Request received. Reference {reference}. We will reply by email.';
const planInterest = 'I am interested in Workslip {plan}.';
const workslipPlans = { 'workslip-core': 'Core', 'workslip-drift': 'Drift', 'workslip-complete': 'Complete' };

function newRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function prepareShippyQuote(product) {
  // Consume the handoff once. Reload and Forward can reuse the generated summary
  // on this history entry without saving any of the visitor's form edits.
  const key = 'mr-software-shippy-quote';
  const message = form.elements.message;
  const valid = value => typeof value === 'string' && value.length > 0 && value.length <= message.maxLength;
  let quote = history.state?.shippyQuote;
  try {
    const incoming = sessionStorage.getItem(key);
    if (incoming !== null) {
      // The next form consumes the handoff, even if the visitor reached a
      // different product after interrupting a previous quote request.
      quote = product === 'shippy' && valid(incoming) ? incoming : null;
      sessionStorage.removeItem(key);
      if (quote) history.replaceState({ ...history.state, shippyQuote: quote }, '');
    }
  } catch { /* Storage is optional for a walkthrough. */ }
  if (product !== 'shippy' || !valid(quote)) return;

  const labels = [...document.querySelectorAll('#book-demo [data-label-quote]')].map(node => [node, node.textContent]);
  const rows = message.rows;
  let active = false;
  let otherMessage = quote;
  function showQuote(enabled) {
    if (active === enabled) return;
    active = enabled;
    for (const [node, original] of labels) node.textContent = active ? node.dataset.labelQuote : original;
    message.rows = active ? 10 : rows;
    [message.value, otherMessage] = [otherMessage, message.value];
  }
  const updateProduct = () => showQuote(form.elements.product.value === 'shippy');
  updateProduct();
  form.elements.product.addEventListener('change', updateProduct);
  form.addEventListener('reset', () => {
    form.elements.product.removeEventListener('change', updateProduct);
    showQuote(false);
    history.replaceState({ ...history.state, shippyQuote: null }, '');
  }, { once: true });
}

function workslipPlan() {
  // The public plan buttons pass the chosen plan as ?pakke=. Own keys only: an
  // inherited name such as ?pakke=toString must not count as a plan. The
  // prototype call keeps older browsers without Object.hasOwn working.
  const key = new URLSearchParams(window.location.search).get('pakke');
  return key && Object.prototype.hasOwnProperty.call(workslipPlans, key) ? workslipPlans[key] : null;
}

function prepareWorkslipPlan(product, plan) {
  // Only known Workslip plans prefill the editable message. packageId stays
  // empty: these plans are quoted by hand and are not active in the
  // self-service catalogue.
  const message = form.elements.message;
  if (product !== 'workslip' || !plan || message.value) return;
  message.value = translate(planInterest).replace('{plan}', () => plan);
}

if (form && result) {
  const plan = workslipPlan();
  // A known ?pakke= plan selects Workslip even when the link lost its hash.
  const product = /^#book-demo-(workslip|shippy)$/.exec(window.location.hash)?.[1] ?? (plan ? 'workslip' : undefined);
  if (product) form.elements.product.value = product;
  prepareShippyQuote(product);
  prepareWorkslipPlan(product, plan);

  // The company site and commercial Worker are released independently. Do not
  // offer a value the active Worker cannot persist as its own enquiry category.
  const other = form.querySelector('option[value="other"]');
  if (other) fetch(endpoint, { signal: AbortSignal.timeout(3000), credentials: 'omit' })
    .then(response => response.ok ? response.json() : null)
    .then(value => {
      if (value?.supportsOtherProduct === true) {
        other.disabled = false;
        other.hidden = false;
      }
    }).catch(() => {});
  let pending = null;
  const value = name => String(form.elements[name]?.value ?? '');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.getAttribute('aria-busy') === 'true' || !form.reportValidity()) return;
    const button = form.querySelector('button[type="submit"]');
    form.setAttribute('aria-busy', 'true');
    button.disabled = true;
    result.hidden = false;
    delete result.dataset.feedback;
    result.textContent = translate(sending);
    try {
      const fields = {
        company: value('company').trim(),
        name: value('name').trim(),
        email: value('email').trim(),
        product: value('product'),
        packageId: '',
        message: value('message').trim(),
        website: value('website'),
      };
      const fingerprint = JSON.stringify(fields);
      if (!pending || pending.fingerprint !== fingerprint) pending = { fingerprint, requestId: newRequestId() };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
        body: JSON.stringify({ requestId: pending.requestId, ...fields }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const fallback = response.status === 429 ? rateLimited : retry;
        // The API's error detail is English; Danish visitors get localized recovery guidance.
        result.textContent = danish ? translate(fallback) : typeof payload?.error === 'string' ? payload.error : fallback;
        return;
      }
      if (payload?.received !== true || typeof payload.reference !== 'string') {
        result.textContent = translate(unconfirmed);
        return;
      }
      form.reset();
      result.textContent = translate(received).replace('{reference}', () => payload.reference);
      result.dataset.feedback = 'confirmed';
      confirm(result);
      pending = null;
      // The enquiry event is a Google tag, so it waits for the same Allow choice as the container.
      try {
        if (localStorage.getItem('mr-software-tag-choice') === 'allow') {
          (window.dataLayer ??= []).push({ event: 'demo_enquiry_submitted' });
          if (typeof window.rdt === 'function') window.rdt('track', 'Lead', { conversionId: payload.reference });
        }
      } catch {
        // Storage can be blocked. The event stays off.
      }
    } catch {
      result.textContent = translate(unconfirmed);
    } finally {
      form.removeAttribute('aria-busy');
      button.disabled = false;
      result.focus();
    }
  });
}
