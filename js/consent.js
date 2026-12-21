// Every public page asks once whether the visitor allows the Meta Pixel, and loads it only after Allow.
// The answer stays in this browser's local storage and is sent nowhere. Until Allow, nothing on the page
// talks to Meta. The privacy policy in tools/azure-minimum-pages.mjs says so: change it with this file.
const pixelId = '1581741323220105';
const key = 'mr-software-consent';
const banner = document.getElementById('consent');
const settings = document.querySelector('[data-consent="open"]');
let reopened = false;

function answer() {
  try { return localStorage.getItem(key); } catch { return null; }
}
function remember(value) {
  try { localStorage.setItem(key, value); return; } catch { /* full or refused */ }
  // Without room for the new answer, an old Allow must not outlive it: forget it, so the next page asks again.
  try { localStorage.removeItem(key); } catch { /* nothing kept */ }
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

// The pixel's first-party cookies, on this host and on each parent domain Meta may have set them for.
function forgetMetaPixel() {
  const parts = location.hostname.split('.');
  const domains = [''];
  for (let i = 0; i < parts.length - 1; i++) domains.push('; domain=.' + parts.slice(i).join('.'));
  for (const name of ['_fbp', '_fbc']) {
    for (const domain of domains) document.cookie = name + '=; Max-Age=0; path=/' + domain;
  }
}

function choose(value) {
  // A browser that refuses storage forgets the earlier Allow, but the loaded pixel shows it.
  const withdrawn = (answer() === 'allow' || Boolean(window.fbq)) && value !== 'allow';
  remember(value);
  banner.hidden = true;
  if (withdrawn) {
    // Meta's own switch stops the loaded pixel from sending anything more from this page.
    window.fbq?.('consent', 'revoke');
    forgetMetaPixel();
    // A loaded pixel cannot be unloaded, so the page starts again without it. A browser that still holds the
    // old Allow would load the pixel again on that new page, so this page stays, with the pixel switched off.
    if (answer() !== 'allow') {
      location.reload();
      return;
    }
  }
  if (value === 'allow') {
    // A pixel this page switched off on withdrawal is switched on again; otherwise it loads now.
    if (window.fbq) window.fbq('consent', 'grant');
    else loadMetaPixel();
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
if (current === 'allow') loadMetaPixel();
else if (current !== 'necessary') banner.hidden = false;
