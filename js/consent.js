// Every public page asks once whether the visitor allows our statistics and ad tags, and loads them only after Accept:
// the Meta Pixel, and Google Tag Manager with the LinkedIn Insight Tag, Google Ads and Google Analytics. The answer
// stays in this browser's local storage and is sent nowhere. Until Accept, nothing on the page talks to Meta, LinkedIn
// or Google. The privacy policy in tools/azure-site-copy.mjs says so: change it with this file.
const pixelId = '1581741323220105';
const containerId = 'GTM-NXM5QX56';
// LinkedIn's number for the conversion "mrsoftware.dk - contact form sent" in Campaign Manager.
const linkedInConversion = 33307010;
const key = 'mr-software-consent-6';
// The first question named Meta only, the second only page views, the third not the contact form, the fourth said
// that only Meta hears about it, and the fifth named no statistics. A no still counts; an old Allow does not cover the
// rest, so the page asks again.
const olderKeys = ['mr-software-consent', 'mr-software-consent-2', 'mr-software-consent-3', 'mr-software-consent-4', 'mr-software-consent-5'];
const banner = document.getElementById('consent');
const settings = document.querySelector('[data-consent="open"]');
// A product page names its product on <main>. The other pages have none.
const product = document.querySelector('main[data-product]')?.dataset.product;
// True while the visitor's Allow holds and the pixel is loaded.
let measuring = false;

function stored(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}
function forget(name) {
  try { localStorage.removeItem(name); } catch { /* nothing kept */ }
}
function answer() {
  return stored(key) ?? (olderKeys.some(name => stored(name) === 'necessary') ? 'necessary' : null);
}
function remember(value) {
  // Without room for the new answer, an old Allow must not outlive it: forget it, so the next page asks again.
  try { localStorage.setItem(key, value); } catch { forget(key); }
  olderKeys.forEach(forget);
}

// Meta's own Pixel base code (with Meta's n.push=n). The noscript image from the same
// snippet is left out on purpose: it reports a visit without JavaScript, so without an answer.
function loadMetaPixel() {
  if (window.fbq) return;
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');
  // Meta's automatic events would also report every button click (the withdrawal click too) and page details. The
  // visitor allowed page views, the product shown and that they contact us, so the automatic events stay off, before
  // init as Meta requires.
  window.fbq('set', 'autoConfig', false, pixelId);
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
  if (product) window.fbq('track', 'ViewContent', { content_name: product });
  measuring = true;
}

// A click on the email address next to a contact button or the form. The addresses in the privacy policy do not count:
// people use them to ask about their data or to complain to the authority. After a withdrawal the pixel would keep the
// event and send it on a later Allow, so nothing is handed to it then.
document.addEventListener('click', event => {
  if (measuring && event.target.closest('[data-email] a[href^="mailto:"]')) window.fbq('track', 'Contact');
});
// js/contact.js says when Saley has confirmed an enquiry, with the name of the product the visitor chose, if any. Meta
// is told the product too. LinkedIn and Google are told only that a form was sent: the container's Google Ads conversion
// tag waits for this event name.
document.addEventListener('enquiry-sent', event => {
  if (!measuring) return;
  window.fbq('track', 'Lead', ...(event.detail ? [{ content_name: event.detail }] : []));
  window.lintrk('track', { conversion_id: linkedInConversion });
  window.dataLayer.push({ event: 'demo_enquiry_submitted' });
});

// Google Tag Manager holds the LinkedIn Insight Tag, Google Ads and Google Analytics. Each tag there names the consent
// it needs. The question names ads and statistics, so an Accept grants both and the container's Google Analytics tag
// starts with the ad tags. A tag added in the container also needs its hosts in the content security policy and its
// own lines in the privacy policy.
const tagConsent = value => ({ ad_storage: value, ad_user_data: value, ad_personalization: value, analytics_storage: value });

function loadTagManager() {
  if (window.gtag) return;
  // The LinkedIn tag would also report clicks and time on the page (LinkedIn's Website Actions). The visitor allowed
  // LinkedIn page views and sent forms only, and LinkedIn has no documented switch, so this marks that part as already
  // started and the tag skips it. The content security policy is the second lock: it lets the tag send its images, not
  // the requests that carry clicks.
  window.ORIBILI = { scriptInitialized: true };
  // LinkedIn's own queue. It holds a sent form until the tag has loaded and takes over.
  window.lintrk = (...call) => { window.lintrk.q.push(call); };
  window.lintrk.q = [];
  window.dataLayer = [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', tagConsent('granted'));
  // Google's tag would otherwise look for an email address, a phone number and a postal address on the page and send
  // them hashed when the visitor sends the form. Naming the visitor's details here, as none, stops that search.
  window.gtag('set', 'user_data', {});
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=' + containerId;
  document.head.append(script);
}

function loadTags() {
  loadMetaPixel();
  loadTagManager();
}

// The tags' first-party cookies, on this host and on each parent domain they may have been set for, and what
// LinkedIn, Google Ads and Meta keep in local storage. Google Analytics keeps _ga and one cookie per property, _ga_<id>.
function forgetTags() {
  ['li_adsId', '_gcl_ls', 'lastExternalReferrer', 'lastExternalReferrerTime'].forEach(forget);
  const parts = location.hostname.split('.');
  const domains = [''];
  for (let i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
  const names = document.cookie.split('; ').map(cookie => cookie.split('=')[0]);
  for (const name of names.filter(name => /^(_fb[pc]|li_(fat_id|giant|adsId)|_gcl_\w+|_ga(_\w+)?)$/.test(name))) {
    for (const domain of domains) document.cookie = name + '=; Max-Age=0; path=/' + domain;
  }
}

function choose(value) {
  // A browser that refuses storage forgets the earlier Allow, but the loaded pixel shows it.
  const allowed = [key, ...olderKeys].some(name => stored(name) === 'allow') || Boolean(window.fbq);
  const withdrawn = allowed && value !== 'allow';
  remember(value);
  banner.close();
  if (withdrawn) {
    measuring = false;
    // Meta's and Google's own switches stop the loaded tags from sending anything more from this page. The LinkedIn
    // tag sent its one page view when it loaded and sends nothing more by itself.
    window.fbq?.('consent', 'revoke');
    window.gtag?.('consent', 'update', tagConsent('denied'));
    forgetTags();
    // A loaded tag cannot be unloaded, so the page starts again without them. A browser that still holds the
    // old Allow would load them again on that new page, so this page stays, with the tags switched off.
    if (answer() !== 'allow') {
      location.reload();
      return;
    }
  }
  if (value === 'allow') {
    // Tags this page switched off on withdrawal are switched on again; otherwise they load now.
    if (window.fbq) {
      window.fbq('consent', 'grant');
      measuring = true;
      window.gtag('consent', 'update', tagConsent('granted'));
    } else {
      loadTags();
    }
  }
}

banner.addEventListener('click', event => {
  const value = event.target.closest('[data-consent]')?.dataset.consent;
  if (value === 'allow' || value === 'necessary') choose(value);
});
// The question stands in the middle of the screen, over a page that waits for the answer. Escape closes it without one:
// nothing loads, an earlier answer stays, and without one the next page asks again. The browser then puts the focus
// back where it was.
// The focus starts on the heading (autofocus), not on an answer: a focused button changes colour, and the two answers
// must look the same.
settings.addEventListener('click', () => banner.showModal());
settings.hidden = false;

const current = answer();
if (current === 'allow') loadTags();
// The question links to the privacy policy, so it must not cover that page. There the footer's Cookie settings asks.
else if (current !== 'necessary' && !document.getElementById('cookies')) banner.showModal();
