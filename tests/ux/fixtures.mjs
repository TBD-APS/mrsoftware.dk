// A valid v1 catalog with no items: the price script reads it as an empty price list.
export const EMPTY_SHOP_CATALOG = Object.freeze({ version: 'v1', currency: 'DKK', priceBasis: 'excluding_vat', vatRateBp: 2500, items: [] });

// Isolated contexts use real dashboard code and synthetic Authy sign-ins on
// loopback. Production credentials and ChatGPT sessions are never used.
export async function prepareContext(context, base, { signedIn = true, tagChoice = 'necessary', smoothScroll = false } = {}) {
  const port = new URL(base).port;
  // The site scrolls smoothly. On a busy machine Playwright presses or hovers while the page still glides,
  // so the release lands beside the button or the card slides away. Jump instead.
  // Pass smoothScroll: true when the test is about the site's own scrolling.
  if (!smoothScroll) {
    await context.addInitScript(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('html { scroll-behavior: auto !important; }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
  }
  // Most public-page tests store a choice so the banner does not cover a control.
  // Pass tagChoice: null to leave the visitor undecided.
  if (tagChoice) {
    await context.addInitScript(choice => {
      try { localStorage.setItem('mr-software-tag-choice', choice); }
      catch { /* A page that blocks storage still loads. */ }
    }, tagChoice);
  }
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    // The public site asks for this container. The gate answers locally and does not call Google.
    if (url.hostname === 'www.googletagmanager.com' && url.pathname === '/gtm.js' && url.searchParams.get('id') === 'GTM-NXM5QX56') {
      return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '' });
    }
    // The price script asks the shop. Answer with an empty list here so the
    // request is not aborted into a console error. A test that needs prices
    // registers its own page route, which wins over this one.
    if (url.hostname === 'shop.mrsoftware.dk' && (url.pathname === '/api/v1/shop/mr-software/catalog' || url.pathname === '/api/shop/mr-software/prices')) {
      return route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(EMPTY_SHOP_CATALOG) });
    }
    if (['dashboard.mrsoftware.dk', 'mrsoftware.dk'].includes(url.hostname) && url.port === port) {
      // A late request (e.g. the favicon) can still be in flight when a test closes its server.
      const response = await context.request.get(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { maxRedirects: 0, headers: { 'x-test-host': url.hostname, 'x-test-access': signedIn ? 'allow' : 'deny' } }).catch(() => null);
      // Closing the context disposes that response before the fulfill lands. Only that teardown race is ignored.
      return response ? route.fulfill({ response }).catch(error => { if (!context.isClosed()) throw error; }) : route.abort().catch(() => {});
    }
    return route.abort();
  });
}
