// Every public page asks once whether the visitor allows our ad tags, and loads them only after Allow: the Meta Pixel,
// and Google Tag Manager with the LinkedIn Insight Tag and Google Ads. The answer stays in this browser's local
// storage and is sent nowhere. Until Allow, nothing on the page talks to Meta, LinkedIn or Google. The privacy policy
// in tools/azure-minimum-pages.mjs says so: change it with this file.
const pixelId = '1581741323220105';
const containerId = 'GTM-NXM5QX56';
const key = 'mr-software-consent-2';
// The first question named Meta only. A no still counts; an old Allow does not cover the others, so the page asks again.
const metaOnlyKey = 'mr-software-consent';
const banner = document.getElementById('consent');
const settings = document.querySelector('[data-consent="open"]');
let reopened = false;

function stored(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}
function forget(name) {
  try { localStorage.removeItem(name); } catch { /* nothing kept */ }
}
function answer() {
  return stored(key) ?? (stored(metaOnlyKey) === 'necessary' ? 'necessary' : null);
}
function remember(value) {
  // Without room for the new answer, an old Allow must not outlive it: forget it, so the next page asks again.
  try { localStorage.setItem(key, value); } catch { forget(key); }
  forget(metaOnlyKey);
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
  // Meta's automatic events would also report the visitor's button clicks (the withdrawal click too) and page
  // details. The visitor allowed page views only, so they stay off, before init as Meta requires.
  window.fbq('set', 'autoConfig', false, pixelId);
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

// Google Tag Manager holds the LinkedIn Insight Tag and Google Ads. Each tag there names the consent it needs. The
// visitor allowed ads only, so analytics_storage stays denied and the container's Google Analytics tag never starts:
// statistics are another purpose and need a question of their own. A tag added in the container also needs its hosts
// in the content security policy and its own lines in the privacy policy.
const adConsent = value => ({ ad_storage: value, ad_user_data: value, ad_personalization: value });

function loadTagManager() {
  if (window.gtag) return;
  // The LinkedIn tag would also report clicks and time on the page (LinkedIn's Website Actions). The visitor allowed
  // page views only, and LinkedIn has no documented switch, so this marks that part as already started and the tag
  // skips it. The content security policy is the second lock: it lets the tag send its page view image, not the
  // requests that carry clicks.
  window.ORIBILI = { scriptInitialized: true };
  window.dataLayer = [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', { ...adConsent('granted'), analytics_storage: 'denied' });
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
// LinkedIn and Google Ads keep in local storage.
function forgetTags() {
  forget('li_adsId');
  forget('_gcl_ls');
  const parts = location.hostname.split('.');
  const domains = [''];
  for (let i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
  const names = document.cookie.split('; ').map(cookie => cookie.split('=')[0]);
  for (const name of names.filter(name => /^(_fb[pc]|li_(fat_id|giant|adsId)|_gcl_\w+)$/.test(name))) {
    for (const domain of domains) document.cookie = name + '=; Max-Age=0; path=/' + domain;
  }
}

function choose(value) {
  // A browser that refuses storage forgets the earlier Allow, but the loaded pixel shows it.
  const allowed = [key, metaOnlyKey].some(name => stored(name) === 'allow') || Boolean(window.fbq);
  const withdrawn = allowed && value !== 'allow';
  remember(value);
  banner.hidden = true;
  if (withdrawn) {
    // Meta's and Google's own switches stop the loaded tags from sending anything more from this page. The LinkedIn
    // tag sent its one page view when it loaded and sends nothing more by itself.
    window.fbq?.('consent', 'revoke');
    window.gtag?.('consent', 'update', adConsent('denied'));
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
      window.gtag('consent', 'update', adConsent('granted'));
    } else {
      loadTags();
    }
  }
  if (reopened) settings.focus();
  reopened = false;
}

banner.addEventListener('click', event => {
  const value = event.target.closest('[data-consent]')?.dataset.consent;
  if (value === 'allow' || value === 'necessary') choose(value);
});
settings.addEventListener('click', () => {
  reopened = true;
  banner.hidden = false;
  banner.querySelector('button').focus();
});
settings.hidden = false;

const current = answer();
if (current === 'allow') loadTags();
else if (current !== 'necessary') banner.hidden = false;
