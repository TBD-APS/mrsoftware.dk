// Every public page asks once whether the visitor allows statistics, ads or both, and loads only what was accepted: for
// ads the Meta Pixel and, in Google Tag Manager, the LinkedIn Insight Tag and Google Ads; for statistics Google
// Analytics, in the same container. The answer stays in this browser's local storage and is sent nowhere. Until an
// answer, nothing on the page talks to Meta, LinkedIn or Google. The privacy policy in tools/azure-site-copy.mjs says so:
// change it with this file.
// OpenAI's Measurement Pixel, for our ads in ChatGPT, belongs to the ads too, but only while openAiAds in
// tools/azure-minimum-pages.mjs is on. The question then names OpenAI and says so in its markup. Without that mark this
// file neither loads the pixel nor reads, writes or removes anything of its.
const pixelId = '1581741323220105';
const containerId = 'GTM-NXM5QX56';
// OpenAI's number for the pixel in Ads Manager. shop.mrsoftware.dk (TBD-APS/shoppy) uses the same one.
const openAiPixelId = '6ZwSr3U4EYjiJ3xtDvBmAv';
// LinkedIn's number for the conversion "mrsoftware.dk - contact form sent" in Campaign Manager.
const linkedInConversion = 33307010;
const banner = document.getElementById('consent');
const openAi = banner.hasAttribute('data-openai-pixel');
// The question that names OpenAI has its own key. Turning the pixel on or off changes which of the two is asked.
const [key, otherKey] = openAi ? ['mr-software-consent-7', 'mr-software-consent-6'] : ['mr-software-consent-6', 'mr-software-consent-7'];
// The answer is 'allow' for both purposes, 'statistics' or 'marketing' for one of them, or 'necessary' for none.
const purposesOf = value => value === 'allow' ? ['statistics', 'marketing'] : value === 'statistics' || value === 'marketing' ? [value] : [];
// The first question named Meta only, the second only page views, the third not the contact form, the fourth said
// that only Meta hears about it, and the fifth named no statistics. A no still counts; an old Allow does not cover the
// rest, so the page asks again.
const olderKeys = ['mr-software-consent', 'mr-software-consent-2', 'mr-software-consent-3', 'mr-software-consent-4', 'mr-software-consent-5', otherKey];
const settings = document.querySelector('[data-consent="open"]');
// The two purposes as boxes, the button that shows them, and the answer that then accepts the ticked ones only.
const choices = document.getElementById('consent-choices');
const boxes = [...choices.querySelectorAll('input')];
const chooser = banner.querySelector('[data-consent="choose"]');
const accept = banner.querySelector('[data-all]');
// A product page names its product on <main>. The other pages have none.
const product = document.querySelector('main[data-product]')?.dataset.product;
// True while the visitor's yes to ads holds and the pixel is loaded.
let measuring = false;
// The purposes whose tags this page has switched on, or null while it has loaded none.
let on = null;
// The one purpose this page is locked to, when the visitor accepted one only.
let locked = null;

function stored(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}
function forget(name) {
  try { localStorage.removeItem(name); } catch { /* nothing kept */ }
}
function answer() {
  // Statistics without ads is a no to every ad company, whether or not the question named OpenAI.
  return stored(key) ?? (stored(otherKey) === 'statistics' ? 'statistics' : olderKeys.some(name => stored(name) === 'necessary') ? 'necessary' : null);
}
function remember(value) {
  // Without room for the new answer, an old Allow must not outlive it: forget it, so the next page asks again.
  try { localStorage.setItem(key, value); } catch { forget(key); }
  olderKeys.forEach(forget);
}

// The site's policy lets in the hosts of every tag. A visitor who accepted one purpose gets a second, narrower policy
// here before anything loads, so the other purpose's tags can neither load nor report, whatever the container holds.
// A browser adds a policy from a meta element to the one the page came with: it can close hosts, never open them.
// tests/azure-public-origin.test.mjs checks that the two together name exactly the hosts of the site's policy.
const locks = {
  statistics: "script-src 'self' https://www.googletagmanager.com; img-src 'self' https://www.googletagmanager.com https://*.google-analytics.com; connect-src 'self' https://saley.mrsoftware.dk https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com",
  marketing: `script-src 'self' https://connect.facebook.net https://www.googletagmanager.com https://googleads.g.doubleclick.net https://snap.licdn.com${openAi ? ' https://bzrcdn.openai.com' : ''}; img-src 'self' https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.dk https://px.ads.linkedin.com https://px4.ads.linkedin.com https://www.linkedin.com${openAi ? ' https://bzr.openai.com' : ''}; connect-src 'self' https://saley.mrsoftware.dk https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://www.google.com https://www.google.dk${openAi ? ' https://bzr.openai.com' : ''}`,
};
function lock(purpose) {
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = locks[purpose];
  document.head.append(policy);
  locked = purpose;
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

// How far this page has come with OpenAI's pixel: null, 'loading', 'loaded' or 'started'. And whether a form was sent
// while it was still on its way.
let openAiState = null;
let formWaits = false;

// Nothing is handed to the pixel before its script is here and the yes still stands, so a no while it loads leaves it
// with nothing to report. It is never told of a visitor who said no from the start: it reports even then.
// Starting it reports the page's address, without what follows the ?, and the page the visitor came from.
function loadOpenAiPixel() {
  if (openAiState) return startOpenAiPixel();
  openAiState = 'loading';
  // OpenAI's own queue. Its script looks for it and takes over.
  window.oaiq = (...call) => { window.oaiq.q.push(call); };
  window.oaiq.q = [];
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
  script.addEventListener('load', () => {
    openAiState = 'loaded';
    startOpenAiPixel();
  });
  document.head.append(script);
}
function startOpenAiPixel() {
  if (!measuring || openAiState === 'loading') return;
  // The pixel keeps its own note of a no on .mrsoftware.dk, which the shop shares, and would follow one left there. So it
  // is told of the yes, each time and before it starts.
  window.oaiq('consent', true);
  if (openAiState === 'loaded') window.oaiq('init', { pixelId: openAiPixelId });
  openAiState = 'started';
  if (formWaits) tellOpenAiFormSent();
}
function tellOpenAiFormSent() {
  formWaits = openAiState !== 'started';
  if (!formWaits) window.oaiq('measure', 'lead_created', { type: 'customer_action' });
}

// A click on the email address next to a contact button or the form. The addresses in the privacy policy do not count:
// people use them to ask about their data or to complain to the authority. After a withdrawal the pixel would keep the
// event and send it on a later Allow, so nothing is handed to it then.
document.addEventListener('click', event => {
  if (measuring && event.target.closest('[data-email] a[href^="mailto:"]')) window.fbq('track', 'Contact');
});
// js/contact.js says when Saley has confirmed an enquiry, with the name of the product the visitor chose, if any. Meta
// is told the product too. OpenAI, LinkedIn and Google are told only that a form was sent: the container's Google Ads
// conversion tag waits for this event name.
document.addEventListener('enquiry-sent', event => {
  if (!measuring) return;
  window.fbq('track', 'Lead', ...(event.detail ? [{ content_name: event.detail }] : []));
  if (openAi) tellOpenAiFormSent();
  window.lintrk('track', { conversion_id: linkedInConversion });
  window.dataLayer.push({ event: 'demo_enquiry_submitted' });
});

// Google Tag Manager holds the LinkedIn Insight Tag, Google Ads and Google Analytics. Each tag there names the consent
// it needs: the ad consents follow the visitor's answer about ads, and analytics_storage the answer about statistics.
// A tag added in the container also needs its hosts in the content security policy and in the locks above, and its own
// lines in the privacy policy.
const tagConsent = purposes => {
  const ads = purposes.includes('marketing') ? 'granted' : 'denied';
  return { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: purposes.includes('statistics') ? 'granted' : 'denied' };
};

function loadTagManager(purposes) {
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
  window.gtag('consent', 'default', tagConsent(purposes));
  // Google's tag would otherwise look for an email address, a phone number and a postal address on the page and send
  // them hashed when the visitor sends the form. Naming the visitor's details here, as none, stops that search.
  window.gtag('set', 'user_data', {});
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=' + containerId;
  document.head.append(script);
}

function loadTags(purposes) {
  if (purposes.length === 1) lock(purposes[0]);
  if (purposes.includes('marketing')) {
    loadMetaPixel();
    if (openAi) loadOpenAiPixel();
  }
  loadTagManager(purposes);
  on = purposes;
}

// The tags' first-party cookies, on this host and on each parent domain they may have been set for, and what
// LinkedIn, Google Ads and Meta keep in local storage. Google Analytics keeps _ga and one cookie per property, _ga_<id>.
// OpenAI sets its cookies on .mrsoftware.dk, so they are the shop's too. The shop asks by itself and sets them again if
// its own visitor said yes there.
const openAiCookies = /^__(obref|oppref|oppcref|oaiq_consent)$/;
const kept = { marketing: /^(_fb[pc]|li_(fat_id|giant|adsId)|_gcl_\w+)$/, statistics: /^_ga(_\w+)?$/ };
function forgetTags(purposes) {
  if (purposes.includes('marketing')) ['li_adsId', '_gcl_ls', 'lastExternalReferrer', 'lastExternalReferrerTime'].forEach(forget);
  const withOpenAi = openAi && purposes.includes('marketing');
  if (withOpenAi) {
    forget('oaiq_consent');
    try { sessionStorage.removeItem('oaiq_cs:' + openAiPixelId); } catch { /* nothing kept */ }
  }
  const parts = location.hostname.split('.');
  const domains = [''];
  for (let i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
  const names = document.cookie.split('; ').map(cookie => cookie.split('=')[0]);
  for (const name of names.filter(name => (withOpenAi && openAiCookies.test(name)) || purposes.some(purpose => kept[purpose].test(name)))) {
    for (const domain of domains) document.cookie = name + '=; Max-Age=0; path=/' + domain;
  }
}

function choose(value) {
  const next = purposesOf(value);
  // What an earlier answer or this page switched on. An Allow from an earlier question was about ads. A browser that
  // refuses storage forgets the answer, but the page knows what it loaded.
  const had = [...purposesOf(stored(key)), ...purposesOf(stored(otherKey)), ...(olderKeys.some(name => stored(name) === 'allow') ? ['marketing'] : []), ...(on ?? [])];
  const withdrawn = ['statistics', 'marketing'].filter(purpose => had.includes(purpose) && !next.includes(purpose));
  remember(value);
  banner.close();
  if (withdrawn.length) {
    // Meta's, OpenAI's and Google's own switches stop the loaded tags from sending anything more from this page. The
    // LinkedIn tag sent its one page view when it loaded and sends nothing more by itself.
    if (withdrawn.includes('marketing')) {
      measuring = false;
      window.fbq?.('consent', 'revoke');
      formWaits = false;
      if (openAiState === 'started') window.oaiq('consent', false);
    }
    window.gtag?.('consent', 'update', tagConsent(next));
    forgetTags(withdrawn);
    // A loaded tag cannot be unloaded, so the page starts again without it. A browser that still holds the old
    // answer would load it again on that new page, so this page stays, with the tag switched off.
    if (!purposesOf(answer()).some(purpose => withdrawn.includes(purpose))) {
      location.reload();
      return;
    }
  } else if (locked && next.some(purpose => purpose !== locked)) {
    // This page closed the hosts of what the visitor accepts now, and a policy cannot be taken back, so the page
    // starts again. A browser that kept the new answer loads it there; one that keeps nothing asks again.
    location.reload();
    return;
  }
  if (!next.length) return;
  if (!on) {
    loadTags(next);
    return;
  }
  // Tags this page switched off on withdrawal are switched on again; a pixel it never loaded loads now. A page that
  // closed a purpose's hosts cannot open them: there that purpose waits for the next page, and nothing here says it runs.
  const open = locked ? next.filter(purpose => purpose === locked) : next;
  if (open.includes('marketing')) {
    if (window.fbq) {
      window.fbq('consent', 'grant');
      measuring = true;
    } else {
      loadMetaPixel();
    }
    if (openAi) loadOpenAiPixel();
  }
  window.gtag('consent', 'update', tagConsent(open));
  on = open;
}

// The two boxes are away until the visitor asks to choose. With them in view, the first answer accepts the ticked ones.
function showChoices(open) {
  choices.hidden = !open;
  chooser.setAttribute('aria-expanded', String(open));
  accept.dataset.consent = open ? 'selected' : 'allow';
  accept.textContent = open ? accept.dataset.selected : accept.dataset.all;
  // On a low screen the words scroll under the answers, so the boxes are brought into view.
  if (open) choices.scrollIntoView({ block: 'start' });
}
// The question opens as the visitor last answered it: someone who accepted one purpose sees the two boxes, with that
// one ticked. Nothing is ticked before the visitor has said yes to it.
function ask() {
  const held = purposesOf(answer());
  for (const box of boxes) box.checked = held.includes(box.value);
  banner.showModal();
  showChoices(held.length === 1);
}

banner.addEventListener('click', event => {
  const value = event.target.closest('[data-consent]')?.dataset.consent;
  if (value === 'choose') showChoices(choices.hidden);
  else if (value === 'selected') {
    const picked = boxes.filter(box => box.checked).map(box => box.value);
    choose(picked.length === 2 ? 'allow' : picked[0] ?? 'necessary');
  } else if (value === 'allow' || value === 'necessary') choose(value);
});
// The question stands in the middle of the screen, over a page that waits for the answer. Escape closes it without one:
// nothing loads, an earlier answer stays, and without one the next page asks again. The browser then puts the focus
// back where it was.
// The focus starts on the heading (autofocus), not on an answer: a focused button changes colour, and the two answers
// must look the same.
settings.addEventListener('click', ask);
settings.hidden = false;

const current = answer();
if (purposesOf(current).length) loadTags(purposesOf(current));
// The question links to the privacy policy, so it must not cover that page. There the footer's Cookie settings asks.
else if (current !== 'necessary' && !document.getElementById('cookies')) ask();
