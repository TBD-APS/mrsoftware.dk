// Isolated contexts use real dashboard code and synthetic Access credentials on
// loopback. Production credentials and ChatGPT sessions are never used.
export async function prepareContext(context, base, { signedIn = true, tagChoice = 'necessary' } = {}) {
  const port = new URL(base).port;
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
    if (['dashboard.mrsoftware.dk', 'mrsoftware.dk'].includes(url.hostname) && url.port === port) {
      // A late request (e.g. the favicon) can still be in flight when a test closes its server.
      const response = await context.request.get(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { maxRedirects: 0, headers: { 'x-test-host': url.hostname, 'x-test-access': signedIn ? 'allow' : 'deny' } }).catch(() => null);
      // Closing the context disposes that response before the fulfill lands. Only that teardown race is ignored.
      return response ? route.fulfill({ response }).catch(error => { if (!context.isClosed()) throw error; }) : route.abort().catch(() => {});
    }
    return route.abort();
  });
}
