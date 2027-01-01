import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { createAzurePublicOrigin, minimumContentSecurityPolicy, preferredEncoding, prefersMarkdown } from '../tools/azure-public-origin.mjs';
import { completeAzureHomepageContent, renderAzureHomepage, renderAzureHomepagePreview, renderAzureHomepageMarkdown, renderAzureMinimumPages, validateAzureHomepageContent } from '../tools/azure-minimum-pages.mjs';
import { localeFromPath, localeHome, localeUrl, publicLocales, stripLocalePrefix } from '../tools/azure-locales.mjs';
import { copy } from '../tools/azure-site-copy.mjs';
import { PublicHomeUnavailable } from '../tools/azure-home-publication.mjs';
import { packageAzurePublic, publicFiles, publicTrees } from '../tools/package-azure-public.mjs';

const SHIPPY_PRICING = 'https://demos.mrsoftware.dk/pricing/?product=shippy';

test('a native public candidate serves both homepages without private state or Worker calls', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  assert.ok(await packageAzurePublic(bundle) > 100);
  for (const name of ['dashboard', 'backoffice', 'commercial', 'worker.mjs', 'data/locales', '.local']) {
    await assert.rejects(access(join(bundle, name)), { code: 'ENOENT' });
  }
  const server = createAzurePublicOrigin(bundle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const get = (path, options) => fetch(origin + path, { redirect: 'manual', ...options });
  assert.deepEqual(await (await get('/health')).json(), { status: 'ok', site: 'mrsoftware', mode: 'azure-public-candidate' });
  for (const [path, lang] of [['/', 'en'], ['/da/', 'da']]) {
    const home = await get(path);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('x-robots-tag'), /noindex/);
    const html = await home.text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'));
    const featured = html.match(/aria-labelledby="featured-products-heading"[\s\S]+?<\/nav>/)?.[0] ?? '';
    const platform = html.match(/aria-labelledby="platform-products-heading"[\s\S]+?<\/section>/)?.[0] ?? '';
    for (const product of ['Tradey', 'Shippy', 'Producey', 'Roady']) {
      assert.match(featured, new RegExp('>' + product + '<'));
      assert.equal((await get((lang === 'da' ? '/da' : '') + '/products/' + product.toLowerCase() + '/')).status, 200);
    }
    for (const product of ['Chatty', 'Markety', 'Authy', 'Filey']) assert.match(platform, new RegExp('>' + product + '<'));
    assert.doesNotMatch(featured + platform, /stripe|buy now|køb nu/i);
  }
  assert.equal((await get('/css/site.css')).headers.get('content-type'), 'text/css; charset=utf-8');
  assert.equal((await get('/da/', { method: 'HEAD' })).status, 200);
  assert.equal(await (await get('/robots.txt')).text(), 'User-agent: *\nDisallow: /\n');
  assert.match(await (await get('/sitemap.xml')).text(), /https:\/\/mrsoftware\.dk\/da\//);
  assert.equal((await get('/pricing/shippy/')).headers.get('location'), SHIPPY_PRICING);
  assert.equal((await get('/da/contact/?pakke=workslip-core')).status, 200);
  for (const [legacy, canonical] of [
    ['/privacy', '/privacy-policy/'], ['/security', '/sikkerhed-og-dataprivatliv/'],
  ]) {
    for (const [suffix, method] of [['', 'GET'], ['/', 'HEAD']]) {
      const alias = await get(legacy + suffix + '?source=legacy', { method });
      assert.equal(alias.status, 301);
      assert.equal(alias.headers.get('location'), 'https://mrsoftware.dk' + canonical + '?source=legacy');
    }
    const page = await get(canonical);
    assert.equal(page.status, 200);
    assert.match(await page.text(), new RegExp('rel="canonical" href="https://mrsoftware[.]dk' + canonical + '"'));
    assert.equal((await get(legacy + '/', { method: 'POST' })).status, 405);
    assert.equal((await get(legacy + '-unknown/')).status, 404);
  }
  for (const path of ['/.local/private-dashboard.json', '/_development/graphs.js', '/backoffice/', '/dashboard/', '/commercial/', '/worker.mjs', '/api/elevenlabs/webhook']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await get('/contact/', { method: 'POST' })).status, 405);
  // fetch() normalizes a backslash to a slash, so send the raw path.
  const raw = path => new Promise((resolve, reject) => {
    request(origin + '/', { path }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject).end();
  });
  for (const path of ['/\\admin/x', '/\\api/elevenlabs/webhook', '/css\\site.css']) assert.equal(await raw(path), 400, path);
});

test('a failed package run removes its partial bundle so a retry can start again', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-fail-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = join(temp, 'source');
  await mkdir(join(source, 'assets'), { recursive: true });
  await writeFile(join(source, 'assets', 'logo.svg'), '<svg/>');
  const bundle = join(temp, 'bundle');
  await assert.rejects(packageAzurePublic(bundle, source), { code: 'ENOENT' });
  await assert.rejects(access(bundle), { code: 'ENOENT' });
  await assert.rejects(packageAzurePublic(bundle, source), { code: 'ENOENT' });
});

test('public files with an uppercase extension are packaged and served with their type', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-case-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = join(temp, 'source');
  for (const tree of publicTrees) await mkdir(join(source, tree), { recursive: true });
  for (const file of publicFiles) {
    await mkdir(join(source, file, '..'), { recursive: true });
    await writeFile(join(source, file), '{}');
  }
  await writeFile(join(source, 'assets', 'Overview.HTML'), '<p>Overview</p>');
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, source);
  await access(join(bundle, 'assets', 'Overview.HTML'));
  const server = createAzurePublicOrigin(bundle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/assets/Overview.HTML');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
});

// What an empty picture or film place looked like in HTML and in Markdown, in each public language.
const unfinishedMedia = /placeholder|^(?:Picture|Billede|Bilde?|Kuva|Afbeelding|Video|Muotokuva|Portr\S+): |come with the film|kommer med filmen|kommen mit dem Film|filmin mukana|komen met de film/im;

test('minimum public website has only supported routes, without auth, CMS or the old commercial host', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-minimum-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  for (const dir of ['backoffice', 'dashboard', 'commercial', 'demo']) {
    await assert.rejects(access(join(bundle, dir)), { code: 'ENOENT' });
  }
  // Only public scripts. The isolated parcel page uses the local Mappy export.
  assert.deepEqual((await readdir(join(bundle, 'js'), { recursive: true })).sort(), ['agent-tools.js', 'consent.js', 'contact.js', 'delight', 'delight/index.js', 'delight/motion.js',
    'homepage.js', 'mappy', 'mappy/checkpoints.js', 'mappy/earth.js', 'motion.js', 'parcel.js', 'shipment-hero.js', 'shipment-route.js', 'webmcp', 'webmcp/index.js']);
  const revision = 'a'.repeat(40);
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true, revision });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts });
  const raw = (path, host, headers = {}) => new Promise((resolve, reject) => {
    request(base + path, { headers: { Host: host, ...headers } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject).end();
  });
  const canonicalTracking=await raw('/da/products/shippy/track/','www.mrsoftware.dk');
  assert.equal(canonicalTracking.status,308);
  assert.equal(canonicalTracking.headers.location,'https://mrsoftware.dk/da/products/shippy/track/');
  assert.equal((await raw('/da/products/shippy/track/?number=test','www.mrsoftware.dk')).status,404);
  assert.equal((await raw('/tracking/v1/parcel','www.mrsoftware.dk')).status,404);
  assert.equal((await raw('/tracking/v1/parcel','mrsoftware.dk')).status,404);
  assert.equal((await raw('/da/products/shippy/track/','mrsoftware.dk')).status,404);
  assert.ok(!(await raw('/da/products/shippy/','mrsoftware.dk')).body.includes('/shippy/track/'));
  assert.deepEqual(await (await get('/health')).json(), {
    status: 'ok', site: 'mrsoftware', mode: 'azure-public-minimum', revision,
  });
  for (const lang of publicLocales) {
    const path = localeHome(lang);
    const page = await get(path);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('x-robots-tag'), /noindex/);
    const html = await page.text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'));
    assert.match(html, /mailto:wp@mrsoftware\.dk/);
    assert.match(html, /<details class="minimum-languages">/);
    assert.equal([...html.matchAll(/<svg class="minimum-flag"/g)].length, publicLocales.length + 1);
    for (const locale of publicLocales) {
      assert.match(html, new RegExp('<a [^>]*href="' + localeHome(locale) + '"[^>]*>\\s*<svg class="minimum-flag"'), locale);
    }
    assert.doesNotMatch(html, /demos\.mrsoftware|<form|<video|<iframe|stripe|backoffice\.mrsoftware/i);
    // The only scripts are the consent banner, the motion, the order example and the front page's read-only agent tools. The JSON-LD block is data.
    assert.deepEqual([...html.matchAll(/<script\b[^>]*>/gi)].map(match => match[0]),
      ['<script type="application/ld+json">', '<script type="module" src="/js/consent.js">', '<script type="module" src="/js/motion.js">', '<script type="module" blocking="render" src="/js/homepage.js">', '<script type="module" src="/js/agent-tools.js">']);
    assert.equal(page.headers.get('content-security-policy'), minimumContentSecurityPolicy);
    assert.match(html, /Tradey[\s\S]+Producey[\s\S]+Shippy[\s\S]+Roady/);
    // Visitors see real pictures only: no empty frame, and no note to ourselves about a film to come.
    for (const picture of ['ready.webp', 'ramp.webp', 'transit.webp', 'received.webp', 'sagsdetaljer.webp', 'rasmus.jpg', 'mahad.jpg']) {
      assert.ok(html.includes('/' + picture + '" width='), path + picture);
    }
    assert.doesNotMatch(html, unfinishedMedia);
    assert.doesNotMatch(html, /<\/li>\\n/);
    // The HTML page varies on Accept and names its Markdown copy.
    assert.equal(page.headers.get('vary'), 'Accept, Accept-Encoding');
    assert.equal(page.headers.get('link'), `<${path}index.md>; rel="alternate"; type="text/markdown", <${path}index.md>; rel="describedby"; type="text/markdown"`
      + ', </.well-known/api-catalog>; rel="api-catalog", </.well-known/ai-catalog.json>; rel="ai-catalog"');
    const browser = await get(path, { headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } });
    assert.equal(browser.headers.get('content-type'), 'text/html; charset=utf-8');
    for (const accept of ['text/markdown', 'text/markdown, text/html, */*', 'text/html;q=0.5, text/markdown;q=0.9']) {
      const agent = await get(path, { headers: { Accept: accept } });
      assert.equal(agent.status, 200, accept);
      assert.equal(agent.headers.get('content-type'), 'text/markdown; charset=utf-8', accept);
      assert.equal(agent.headers.get('vary'), 'Accept, Accept-Encoding', accept);
      assert.equal(agent.headers.get('link'), null, accept);
      const markdown = await agent.text();
      assert.equal(markdown, await (await get(path + 'index.md')).text(), accept);
      assert.match(markdown, /^# \S/);
      assert.match(markdown, /\[Tradey\]\(https:\/\/mrsoftware\.dk\/(?:(?:da|sv|nb|de|fi|nl)\/)?products\/tradey\/\)[\s\S]+\[Roady\]/);
      assert.match(markdown, /\]\(mailto:wp@mrsoftware\.dk\)/);
      assert.doesNotMatch(markdown, unfinishedMedia);
      assert.doesNotMatch(markdown, /<[a-z/]/i);
    }
    const head = await get(path, { method: 'HEAD', headers: { Accept: 'text/markdown' } });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-type'), 'text/markdown; charset=utf-8');
    // Markdown copies are never indexed, not even on the canonical host.
    assert.match((await raw(path, 'mrsoftware.dk', { Accept: 'text/markdown' })).headers['x-robots-tag'], /noindex/);
    assert.match((await raw(path + 'index.md', 'mrsoftware.dk')).headers['x-robots-tag'], /noindex/);
    const security = 'sikkerhed-og-dataprivatliv/';
    const securityRedirect = await get(path + 'security?source=legacy');
    assert.equal(securityRedirect.status, 301);
    assert.equal(securityRedirect.headers.get('location'), 'https://mrsoftware.dk' + path + security + '?source=legacy');
    for (const slug of ['privacy-policy/', security]) {
      const legal = await get(path + slug);
      assert.equal(legal.status, 200, path + slug);
      const html = await legal.text();
      assert.match(html, /<main id="main">/);
      assert.doesNotMatch(html, /foodtrader|href="[^"]*(?:terms-of-service|data-deletion)/, path + slug);
      if (slug === security) assert.match(html, /id="security"/);
      for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)) {
        const response = await get(href);
        assert.equal(response.status, 200, href);
      }
    }
  }
  assert.equal((await get('/da/pricing/shippy/')).headers.get('location'), '/da/#pricing');
  assert.equal((await get('/sv/pricing/shippy/')).headers.get('location'), '/sv/#pricing');
  assert.equal((await get('/de/contact/')).status, 200);
  assert.equal((await get('/contact/', { method: 'HEAD' })).status, 200);
  assert.equal((await get('/contact/', { method: 'POST' })).status, 405);
  // The consent banner talks to nobody until Allow, and then only loads Meta's own Pixel code and our Tag Manager
  // container, and OpenAI's pixel where the question names it (tests/azure-openai-pixel.test.mjs).
  const consent = await get('/js/consent.js');
  assert.equal(consent.status, 200);
  assert.equal(consent.headers.get('content-type'), 'text/javascript; charset=utf-8');
  const consentSource = await consent.text();
  // Outside the two narrower policies, which name hosts in order to close them, it holds those three addresses only.
  const locksSource = consentSource.match(/const locks = \{\n  statistics: "([^"]+)",\n  marketing: `([^`]+)`,\n\};/);
  assert.ok(locksSource, 'consent.js holds one narrower policy for each purpose');
  assert.deepEqual([...consentSource.replace(locksSource[0], '').matchAll(/https?:\/\/[^'"\s]+/g)].map(match => match[0]), ['https://connect.facebook.net/en_US/fbevents.js', 'https://bzrcdn.openai.com/sdk/oaiq.min.js', 'https://www.googletagmanager.com/gtm.js?id=']);
  assert.match(consentSource, /const containerId = 'GTM-NXM5QX56';/);
  // Statistics and ads are answered apart: the three ad consents follow the answer about ads, and analytics_storage
  // the answer about statistics. Nothing in consent.js grants one of them outright.
  assert.ok(consentSource.includes("const ads = purposes.includes('marketing') ? 'granted' : 'denied';\n"
    + "  return { ad_storage: ads, ad_user_data: ads, ad_personalization: ads, analytics_storage: purposes.includes('statistics') ? 'granted' : 'denied' };"));
  assert.deepEqual(consentSource.match(/'granted'/g), ["'granted'", "'granted'"]);
  assert.ok(consentSource.includes("const [key, otherKey] = openAi ? ['mr-software-consent-7', 'mr-software-consent-6'] : ['mr-software-consent-6', 'mr-software-consent-7'];"));
  // A visitor who accepted one purpose gets that purpose's hosts only. Together the two policies name exactly the hosts
  // of the site's policy, so a host added there must be given to a purpose here; neither names a host of the other's tags.
  const sources = policy => Object.fromEntries(['script-src', 'img-src', 'connect-src'].map(name =>
    [name, policy.match(new RegExp(name + ' ([^;]+)'))[1].split(' ')]));
  // The parts the OpenAI pixel needs are empty while it is off.
  const adsLock = locksSource[2].replaceAll(/\$\{openAi \? '[^']+' : ''\}/g, '');
  const [site, statistics, marketing] = [minimumContentSecurityPolicy, locksSource[1], adsLock].map(sources);
  for (const name of Object.keys(site))
    assert.deepEqual([...new Set([...statistics[name], ...marketing[name]])].toSorted(), site[name].toSorted(), name);
  assert.doesNotMatch(locksSource[1], /facebook|linkedin|licdn|doubleclick|googleadservices|www\.google\.|openai/);
  assert.doesNotMatch(adsLock, /analytics|openai|\$/);
  // Before the container loads, LinkedIn's click and dwell reports are switched off.
  const clicksOff = consentSource.indexOf('window.ORIBILI = { scriptInitialized: true };');
  assert.ok(clicksOff > 0 && clicksOff < consentSource.indexOf('https://www.googletagmanager.com/'), 'consent.js switches Website Actions off first');
  assert.doesNotMatch(consentSource, /\bimport\b|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|indexedDB|<noscript/);
  // Session storage is only cleared of the OpenAI pixel's own note, never written or read.
  assert.deepEqual(consentSource.match(/sessionStorage[^(]*\(/g), ['sessionStorage.removeItem(']);
  // Meta's base code says n.push=n; a pasted copy that says n.push=n.loaded=!0 replaces the queue's push with true.
  assert.match(consentSource, /n\.push=n;n\.loaded=!0;/);
  // Automatic events (button clicks, page details) stay off: they are set off before init, which Meta requires.
  // Compare whole lines, not one long regex: the three calls run in this order, one after another. No other code
  // line names autoConfig or init, so an init before the switch, or a later switch back on, fails too.
  const consentLines = consentSource.split('\n').map(line => line.trim());
  const codeLinesNaming = word => consentLines.flatMap((line, index) => !line.startsWith('//') && word.test(line) ? [index] : []);
  const autoConfigLine = consentLines.indexOf("window.fbq('set', 'autoConfig', false, pixelId);");
  assert.ok(autoConfigLine > 0, 'consent.js sets autoConfig off');
  assert.deepEqual(codeLinesNaming(/autoConfig/), [autoConfigLine]);
  const openAiStart = consentLines.indexOf("if (openAiState === 'loaded') window.oaiq('init', { pixelId: openAiPixelId });");
  assert.equal(consentLines[openAiStart - 1], "window.oaiq('consent', true);");
  assert.deepEqual(codeLinesNaming(/\binit\b/), [autoConfigLine + 1, openAiStart]);
  assert.deepEqual(consentLines.slice(autoConfigLine + 1, autoConfigLine + 3), ["window.fbq('init', pixelId);", "window.fbq('track', 'PageView');"]);
  assert.match(consentSource, /const pixelId = '1581741323220105';/);
  // The question and the privacy policy name everything the pixel reports. Another event needs new text and a new key.
  assert.deepEqual([...consentSource.matchAll(/fbq\('track(?:Custom)?', '(\w+)'/g)].map(match => match[1]), ['PageView', 'ViewContent', 'Contact', 'Lead']);
  // Every response of the minimum site allows exactly the ad tags' hosts, and only for what they do there, and Saley
  // for the contact form.
  // No LinkedIn host is in connect-src: the tag would report clicks that way.
  assert.equal(minimumContentSecurityPolicy, "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; upgrade-insecure-requests; " +
    "script-src 'self' https://connect.facebook.net https://www.googletagmanager.com https://googleads.g.doubleclick.net https://snap.licdn.com; img-src 'self' https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.dk https://*.google-analytics.com https://px.ads.linkedin.com https://px4.ads.linkedin.com https://www.linkedin.com; connect-src 'self' https://saley.mrsoftware.dk https://www.facebook.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://ad.doubleclick.net https://www.google.com https://www.google.dk https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com");
  const imports = {
    '/js/agent-tools.js': ['./webmcp/index.js'], '/js/webmcp/index.js': [],
    '/js/homepage.js': ['./shipment-hero.js', './shipment-route.js'], '/js/shipment-hero.js': [], '/js/shipment-route.js': [],
    '/js/motion.js': ['./delight/index.js'], '/js/delight/index.js': ['./motion.js'], '/js/delight/motion.js': [],
  };
  for (const path of Object.keys(imports)) {
    const script = await get(path);
    assert.equal(script.status, 200, path);
    assert.equal(script.headers.get('content-type'), 'text/javascript; charset=utf-8', path);
    // Imports stay on this site and nothing is fetched or stored.
    const source = await script.text();
    assert.deepEqual([...new Set([...source.matchAll(/\b(?:from\s+|import\()'([^']+)'/g)].map(match => match[1]))], imports[path], path);
    assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|document\.cookie|indexedDB/, path);
  }
  // One agent skill, listed in the Agent Skills Discovery v0.2.0 index with the digest of its exact bytes.
  const skills = await get('/.well-known/agent-skills/index.json');
  assert.equal(skills.status, 200);
  assert.equal(skills.headers.get('content-type'), 'application/json');
  assert.equal(skills.headers.get('access-control-allow-origin'), '*');
  assert.equal(skills.headers.get('cache-control'), 'public, max-age=3600');
  const index = await skills.json();
  assert.deepEqual(Object.keys(index), ['$schema', 'skills']);
  assert.equal(index.$schema, 'https://schemas.agentskills.io/discovery/0.2.0/schema.json');
  assert.equal(index.skills.length, 1);
  const [entry] = index.skills;
  assert.match(entry.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.deepEqual([entry.type, entry.url], ['skill-md', '/.well-known/agent-skills/mr-software/SKILL.md']);
  const skill = await get(entry.url);
  assert.equal(skill.status, 200);
  assert.equal(skill.headers.get('content-type'), 'text/markdown; charset=utf-8');
  assert.match(skill.headers.get('x-robots-tag'), /noindex/);
  const bytes = Buffer.from(await skill.arrayBuffer());
  assert.equal(entry.digest, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
  const text = bytes.toString('utf8');
  assert.equal(text.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/)?.slice(1).join('|'), entry.name + '|' + entry.description);
  assert.ok(entry.description.length <= 1024);
  for (const id of ['tradey', 'producey', 'shippy', 'roady']) {
    assert.match(text, new RegExp('https://mrsoftware\\.dk/products/' + id + '/'));
    assert.match(text, new RegExp('https://mrsoftware\\.dk/sv/products/' + id + '/'));
  }
  for (const home of ['https://mrsoftware.dk/', 'https://mrsoftware.dk/da/', 'https://mrsoftware.dk/sv/', 'https://mrsoftware.dk/nl/']) {
    assert.match(text, new RegExp(home.replaceAll('.', '\\.')));
  }
  assert.match(text, /wp@mrsoftware\.dk/);
  const searchEndpoint = text.match(/^- Search .*? at (\S+)\.$/m)?.[1];
  assert.equal(searchEndpoint, 'https://804a3659-d243-4c08-9233-bdf8c82c2091.search.ai.cloudflare.com/mcp');
  assert.match(text, /Content-Signal: search=yes, ai-input=yes, ai-train=no/);
  assert.doesNotMatch(text, /ai-input=no|do not answer from it/i);
  assert.match(text, /do not use .* to train/i);
  assert.doesNotMatch(text, /<[a-z/]/i);
  for (const path of ['/.well-known/agent-skills/index.json', entry.url]) {
    const head = await get(path, { method: 'HEAD' });
    assert.equal(head.status, 200, path);
    assert.equal(await head.text(), '', path);
    assert.equal((await get(path, { method: 'POST' })).status, 405, path);
  }
  // Every other dot path stays closed, also an encoded or differently cased skill address.
  for (const path of ['/.well-known/agent-skills/other/SKILL.md', '/.well-known/agent-skills/', '/.well-known/security.txt', '/.git/config',
    '/%2Ewell-known/agent-skills/index.json', '/.well-known/agent-skills/MR-SOFTWARE/SKILL.md', '/da/.well-known/agent-skills/index.json']) {
    assert.equal((await get(path)).status, 404, path);
  }
  for (const path of ['/backoffice/', '/dashboard/', '/api/version', '/js/book-demo.js']) {
    const response = await get(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('content-security-policy'), minimumContentSecurityPolicy, path);
  }
  assert.match((await raw('/robots.txt', 'wrong.example')).body, /Disallow: \//);
  // Only the canonical host allows search and AI input. Training stays disallowed.
  assert.equal((await raw('/robots.txt', 'mrsoftware.dk')).body,
    'User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=no\nDisallow:\nSitemap: https://mrsoftware.dk/sitemap.xml\n');
  for (const host of ['mrsoftware.dk:443', 'MRSOFTWARE.DK:8080']) {
    assert.match((await raw('/robots.txt', host)).body, /Sitemap:/);
    assert.equal((await raw('/', host)).headers['x-robots-tag'], undefined);
  }
  for (const host of ['preview.mrsoftware.dk:443', 'www.mrsoftware.dk.evil.example', 'mrsoftware.dk.evil.example:443', 'mrsoftware.dk:invalid']) {
    assert.match((await raw('/robots.txt', host)).body, /Disallow: \//);
    assert.match((await raw('/', host)).headers['x-robots-tag'], /noindex/);
  }
  const canonical = await raw('/', 'mrsoftware.dk');
  assert.equal(canonical.headers['x-robots-tag'], undefined);
  assert.equal(canonical.headers['strict-transport-security'], 'max-age=31536000');
  assert.equal((await raw('/contact/', 'mrsoftware.dk')).headers['x-frame-options'], 'SAMEORIGIN');
  const sitemap = await (await get('/sitemap.xml')).text();
  assert.match(sitemap, /https:\/\/mrsoftware\.dk\/da\//);
  for (const [, address] of sitemap.matchAll(/<loc>https:\/\/mrsoftware\.dk([^<]+)<\/loc>/g)) {
    assert.equal((await get(address)).status, 200, address);
  }
});

test('homepage modules accept only bilingual text snapshots and do not render markup from content', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  const root = fileURLToPath(new URL('../', import.meta.url));
  snapshot.locales.da.hero.title = 'Nova <em>lager</em> & ordre';
  const pages = await renderAzureMinimumPages(root, snapshot);
  const html = pages.get('da/index.html');
  assert.match(html, /Nova &lt;em&gt;lager&lt;\/em&gt; &amp; ordre/);
  assert.doesNotMatch(html, /<em>lager/);
  assert.doesNotMatch(pages.get('index.html'), /Nova/);
  assert.match(html, /data-home-field="hero.title"/);
  // The Markdown copy takes the same text as plain text, with no markup from content.
  assert.equal(pages.get('da/index.md'), renderAzureHomepageMarkdown('da', snapshot));
  assert.match(pages.get('da/index.md'), /^# Nova \\<em\\>lager\\<\/em\\> \\& ordre\n/);
  assert.doesNotMatch(pages.get('index.md'), /Nova/);
  snapshot.locales.da.hero.intro = '1. [klik](javascript:alert(1)) *fed*\n\n- liste';
  snapshot.locales.da.pricing.intro = '# overskrift';
  const markdown = renderAzureHomepageMarkdown('da', snapshot);
  assert.match(markdown, /\n1\\\. \\\[klik\\\]\(javascript:alert\(1\)\) \\\*fed\\\* - liste\n/);
  assert.match(markdown, /\n\\# overskrift\n/);
  // A bare address stays as written, as on the HTML page; no Markdown link syntax is added around it.
  snapshot.locales.da.pricing.intro = 'Se www.example.com';
  assert.match(renderAzureHomepageMarkdown('da', snapshot), /\nSe www\.example\.com\n/);
  assert.throws(() => renderAzureHomepageMarkdown('fr', snapshot), /language/);
  const legacy = { version: 1, locales: { da: snapshot.locales.da, en: snapshot.locales.en } };
  assert.equal(completeAzureHomepageContent(legacy).sv.hero.title, snapshot.locales.sv.hero.title);
  assert.match(renderAzureHomepage('sv', legacy), /<html lang="sv"/);
  await assert.rejects(renderAzureMinimumPages(root, null), /root/);
  assert.throws(() => validateAzureHomepageContent({...snapshot, version: 2}), /version/);
  assert.throws(() => validateAzureHomepageContent({...snapshot, locales: {da: snapshot.locales.da}}), /locales/);
  snapshot.locales.da.demo.href = 'https://staging.invalid/';
  assert.throws(() => validateAzureHomepageContent(snapshot), /da.demo/);
  delete snapshot.locales.da.demo.href;
  snapshot.locales.da.demo.cta = ' ';
  assert.throws(() => validateAzureHomepageContent(snapshot), /da.demo.cta/);
});

test('only an agent that asks for Markdown at least as much as HTML gets Markdown', () => {
  for (const accept of ['text/markdown', 'TEXT/MARKDOWN', 'text/markdown, text/html', 'text/html;q=0.8, text/markdown', 'text/markdown;q=0.5, */*']) {
    assert.equal(prefersMarkdown(accept), true, accept);
  }
  for (const accept of [undefined, '', '*/*', 'text/html', 'text/html, text/markdown;q=0.9', 'text/markdown;q=0', 'text/markdown;q=x',
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', 'text/markdown-extra']) {
    assert.equal(prefersMarkdown(accept), false, String(accept));
  }
});

test('the minimum privacy policy describes the minimum site, not the former one', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-privacy-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum', whatsapp: '' });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const [path, lang] of [['/privacy-policy/', 'en'], ['/da/privacy-policy/', 'da']]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'), path);
    assert.match(html, /<section id="cookies"/, path);
    assert.match(html, /\/mcp/, path);
    assert.match(html, /\/a2a/, path);
    assert.match(html, /saley\.mrsoftware\.dk/, path);
    assert.match(html, /_fbp/, path);
    assert.match(html, /DK46743091/, path);
    assert.match(html, /dt@datatilsynet\.dk/, path);
    assert.match(html, /Cookie settings|Cookie-indstillinger/, path);
    // Tags, website forms, Cloudflare hosting and the closed WhatsApp desk belong to the former website.
    assert.doesNotMatch(html, /GTM-|Reddit|Cloudflare|foodtrader|WhatsApp|form on the site|formular på websitet/i, path);
    assert.equal(html.match(/<section id="saley-email">/g)?.length, 1, path);
    assert.equal(html.match(/<h1>/g)?.length, 1, path);
  }
  // The policy promises this for every public page.
  for (const path of [...publicLocales.flatMap(locale => {
    const home = localeHome(locale);
    return [home, home + 'privacy-policy/', home + 'sikkerhed-og-dataprivatliv/'];
  }), '/unknown/']) {
    const response = await fetch(base + path, { headers: { accept: 'text/html' } });
    assert.equal(response.headers.get('set-cookie'), null, path);
    // Every page loads the consent banner's script and the motion, and only the front pages also load the agent tools.
    // Nothing from Meta, LinkedIn or Google is on the page itself: the banner loads the tags only after Allow.
    const page = await response.text();
    assert.equal(page.split('<script type="module" src="/js/consent.js"></script>').length, 2, path);
    assert.equal(page.split('<script type="module" src="/js/motion.js"></script>').length, 2, path);
    const locale = path === '/unknown/' ? 'en' : localeFromPath(path);
    const labels = copy[locale];
    assert.match(page, new RegExp('<dialog class="minimum-consent" id="consent" aria-label="' + labels.consent + '">'), path);
    // Statistics and ads are two boxes, away and unticked until the visitor asks to choose.
    assert.ok(page.includes(`<fieldset id="consent-choices" aria-label="${labels.choose}" hidden>`), path);
    assert.deepEqual([...page.matchAll(/<input type="checkbox" value="(\w+)">/g)].map(match => match[1]), ['statistics', 'marketing'], path);
    assert.ok(page.includes(`<b>${labels.statistics}.</b> ${labels.statisticsText}`) && page.includes(`<b>${labels.ads}.</b> ${labels.adsText}`), path);
    assert.ok(page.includes(`data-consent="choose" aria-expanded="false" aria-controls="consent-choices">${labels.choose}</button>`), path);
    assert.ok(page.includes(`data-all="${labels.allow}" data-selected="${labels.selected}">${labels.allow}</button>`), path);
    // The banner and the footer speak the page's language.
    const home = localeHome(locale);
    assert.ok(page.includes(`<a href="${home}privacy-policy/#cookies">${labels.consentMore}</a>`), path);
    assert.ok(page.includes(`<button type="button" data-mr-button="plain" data-consent="open" hidden>${labels.settings}</button>`), path);
    assert.ok(page.includes(`<h2 tabindex="-1" autofocus>${labels.consentTitle}</h2>`), path);
    assert.ok(page.includes(`data-consent="allow" data-all="${labels.allow}"`), path);
    assert.ok(page.includes(`data-consent="necessary">${labels.necessary}</button>`), path);
    const html = page.replace('<script type="module" src="/js/consent.js"></script>', '').replace('<script type="module" src="/js/motion.js"></script>', '')
      .replace(/<script type="application\/ld\+json">[^<]*<\/script>/, '')
      .replace(publicLocales.map(localeHome).includes(path) ? '<script type="module" blocking="render" src="/js/homepage.js"></script>' : '', '')
      .replace(publicLocales.map(localeHome).includes(path) ? '<script type="module" src="/js/agent-tools.js"></script>' : '', '');
    assert.doesNotMatch(html, /<script|<noscript|<form|<iframe|\b(?:src|srcset)="(?:https?:)?\/\/|facebook\.(?:net|com)|fbq/i, path);
  }
  for (const locale of ['sv', 'nb', 'de', 'fi', 'nl']) {
    const html = await (await fetch(base + localeHome(locale) + 'privacy-policy/')).text();
    assert.match(html, /\/mcp/);
    assert.match(html, /\/a2a/);
    assert.match(html, /wp@mrsoftware\.dk/);
    assert.doesNotMatch(html, /foodtrader|WhatsApp|Cloudflare|GTM-/i);
  }
});

test('every page of the former website leads to a page of the minimum site', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-former-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const former = join(temp, 'former');
  await packageAzurePublic(former);
  const pages = (await readdir(former, { recursive: true }))
    .filter(file => /(?:^|\/)index\.html$/.test(file) && !file.startsWith('assets/'))
    .map(file => '/' + file.slice(0, -'index.html'.length));
  assert.ok(pages.length >= 58 && pages.includes('/da/products/shippy/'));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts });

  for (const path of pages) {
    const response = await get(path);
    if (response.status === 200) continue;
    assert.ok([301, 307].includes(response.status), path + ' ' + response.status);
    const location = response.headers.get('location');
    assert.match(location, path.startsWith('/da/') ? /^\/da\// : /^\/(?!da\/)/, path);
    const [target, anchor] = location.split('#');
    const landing = await get(target);
    assert.equal(landing.status, 200, path + ' ' + location);
    if (anchor) assert.match(await landing.text(), new RegExp(' id="' + anchor + '"'), path + ' ' + location);
  }
  for (const [path, location] of [
    // Terms and data deletion were only about the closed foodtrader desk; the policy says how to ask for deletion.
    ['/terms-of-service/', '/privacy-policy/'], ['/da/terms-of-service/', '/da/privacy-policy/'],
    ['/data-deletion?source=meta', '/privacy-policy/?source=meta'], ['/da/data-deletion/', '/da/privacy-policy/'],
    ['/demo/roady-live/', '/#roady'], ['/da/cases/dansk-auto-logik/', '/da/#roady'],
    ['/stories/the-offer/', '/#tradey'], ['/stories/the-choices/', '/#tradey'], ['/da/stories/the-shipment/', '/da/#shippy'],
    ['/da/roadmap/', '/da/#products'], ['/foodtrader/', '/#products'],
    ['/da/sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/', '/da/sikkerhed-og-dataprivatliv/'],
    // Addresses without a page of their own, still linked from other apps and old emails.
    ['/demos/', '/#products'], ['/demos/shippy/install/', '/#shippy'], ['/da/products/workslip/', '/da/#products'],
    ['/products/greeny/', '/#products'], ['/features', '/#products'],
    ['/da/demos/tradey/?utm_source=mail', '/da/?utm_source=mail#tradey'],
  ]) {
    const response = await get(path);
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('location'), location, path);
  }
  assert.equal((await get('/pricing/workslip/')).headers.get('location'), '/#pricing');
  assert.equal((await get('/products/shippy/', { method: 'POST' })).status, 405);
  for (const path of ['/products/shippy/photo.webp', '/productsx/', '/stories/../dashboard/']) assert.equal((await get(path)).status, 404, path);
});

test('an unknown address on the minimum site shows a page with a way back', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-missing-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const open = (path, opts = {}) => fetch(base + path, { redirect: 'manual', headers: { Accept: 'text/html,*/*;q=0.8' }, ...opts });
  for (const [path, lang, home] of [
    ['/unknown/', 'en', '/'],
    ['/da/ukendt/', 'da', '/da/'],
    ['/sv/ukendt/', 'sv', '/sv/'],
    ['/dashboard/', 'en', '/'],
    ['/404.html', 'en', '/'],
  ]) {
    const response = await open(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8', path);
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    const html = await response.text();
    assert.match(html, new RegExp('<html lang="' + lang + '"'));
    assert.match(html, /<h1>[^<]+<\/h1>/);
    const main = html.match(/<main id="main">[\s\S]+<\/main>/)[0];
    assert.deepEqual([...main.matchAll(/ href="([^"]+)"/g)].map(match => match[1]),
      [home, ...publicLocales.filter(code => code !== lang).map(localeHome)], path);
    // The missing page asks for consent and loads the motion like every other page, and loads no other script.
    assert.deepEqual([...html.matchAll(/<script\b[^>]*>/gi)].map(match => match[0]), ['<script type="module" src="/js/consent.js">', '<script type="module" src="/js/motion.js">'], path);
    assert.doesNotMatch(html, /rel="canonical"|hreflang|aria-current/);
  }
  assert.equal(await (await open('/unknown/', { method: 'HEAD' })).text(), '');
  // A missing picture or an API call gets the short answer, not a page.
  for (const accept of ['image/avif,image/webp,*/*;q=0.8', 'application/json']) {
    const response = await open('/unknown', { headers: { Accept: accept } });
    assert.equal(response.status, 404);
    assert.equal(await response.text(), 'Not found');
  }
});

test('the private homepage renderer generates inert markup rather than filtering the public page', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  for (const locale of ['da', 'en']) {
    const publicHtml = renderAzureHomepage(locale, snapshot);
    const preview = renderAzureHomepagePreview(locale, snapshot, path => '/private-assets' + path);
    const markers = html => Array.from(html.matchAll(/data-cms-id="([^"]+)"/g), match => match[1]);
    assert.deepEqual(markers(preview), markers(publicHtml));
    assert.equal(markers(preview).length, 21);
    assert.doesNotMatch(preview, /<script\b|<form\b|<a\b[^>]*\bhref=|data-consent=/i);
    assert.match(preview, /href="\/private-assets\/css\/azure-minimum\.css"/);
    assert.match(publicHtml, /src="\/js\/consent\.js"/);
  }
});

async function minimumSite(t, options = {}) {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-seo-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await packageAzurePublic(join(temp, 'bundle'), undefined, { profile: 'minimum' });
  const server = createAzurePublicOrigin(join(temp, 'bundle'), { profile: 'minimum', indexPublic: true, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  // fetch() does not let a caller set Host, and it normalizes the path.
  return (path, { host = 'mrsoftware.dk', method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    request(base, { path, method, headers: { Host: host, ...headers } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject).end();
  });
}

test('the www name leads permanently to the same path and query on the canonical name', async t => {
  const get = await minimumSite(t);
  for (const path of ['/', '/da/?utm_source=mail&x=%C3%A6', '/robots.txt', '/sitemap.xml', '/products/tradey/?a=1', '/privacy?b=2', '/unknown', '/backoffice/', '/health']) {
    for (const host of ['www.mrsoftware.dk', 'WWW.mrsoftware.dk:443']) {
      const response = await get(path, { host });
      assert.equal(response.status, 308, path);
      assert.equal(response.headers.location, 'https://mrsoftware.dk' + path, path);
      assert.equal(response.headers['x-robots-tag'], undefined, path);
    }
  }
  assert.equal((await get('/mcp', { host: 'www.mrsoftware.dk', method: 'POST' })).headers.location, 'https://mrsoftware.dk/mcp');
  // An address the site refuses to read is refused on www too, never forwarded.
  for (const path of ['//evil.example/', '/\\evil.example/', '/%E0%A4%A']) assert.equal((await get(path, { host: 'www.mrsoftware.dk' })).status, 400, path);
  // Every other host keeps answering, unindexed.
  for (const host of ['preview.mrsoftware.dk', 'app.azurecontainerapps.io', 'www.mrsoftware.dk.evil.example']) {
    const response = await get('/', { host });
    assert.equal(response.status, 200, host);
    assert.match(response.headers['x-robots-tag'], /noindex/, host);
  }
});

test('every page in the sitemap describes itself in the server HTML', async t => {
  const get = await minimumSite(t);
  const paths = [...(await get('/sitemap.xml')).body.matchAll(/<loc>https:\/\/mrsoftware\.dk([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.equal(paths.length, 56);
  const titles = new Set(), summaries = new Set();
  const unescape = text => text.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  for (const path of paths) {
    const { status, body, headers } = await get(path);
    assert.equal(status, 200, path);
    assert.equal(headers['x-robots-tag'], undefined, path);
    const one = pattern => { const found = [...body.matchAll(pattern)]; assert.equal(found.length, 1, path + ' ' + pattern); return found[0][1]; };
    const title = one(/<title>([^<]+)<\/title>/g), description = one(/<meta name="description" content="([^"]+)">/g);
    assert.ok(unescape(description).length >= 70 && unescape(description).length <= 160, path + ' ' + description.length);
    titles.add(title); summaries.add(description);
    const url = 'https://mrsoftware.dk' + path, plain = stripLocalePrefix(path);
    const suffix = plain === '/' ? '' : plain.slice(1);
    assert.equal(one(/<link rel="canonical" href="([^"]+)">/g), url);
    assert.deepEqual(Object.fromEntries([...body.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(match => match.slice(1))),
      { ...Object.fromEntries(publicLocales.map(locale => [locale, 'https://mrsoftware.dk' + localeUrl(locale, suffix)])),
        'x-default': 'https://mrsoftware.dk' + localeUrl('en', suffix) }, path);
    assert.equal(one(/<meta property="og:title" content="([^"]+)">/g), title);
    assert.equal(one(/<meta property="og:description" content="([^"]+)">/g), description);
    assert.equal(one(/<meta property="og:url" content="([^"]+)">/g), url);
    const data = JSON.parse(one(/<script type="application\/ld\+json">([^<]+)<\/script>/g));
    assert.equal(data['@context'], 'https://schema.org');
    const product = path.match(/\/products\/([a-z]+)\//)?.[1];
    assert.deepEqual(data['@graph'].map(node => node['@type']),
      plain === '/' ? ['Organization', 'WebSite'] : product ? ['SoftwareApplication', 'BreadcrumbList'] : ['BreadcrumbList'], path);
    // No price, rating or review is claimed while the page shows none.
    assert.doesNotMatch(JSON.stringify(data), /"(?:offers|price\w*|aggregateRating|review)":/i, path);
    if (plain === '/') {
      const [organization] = data['@graph'];
      assert.deepEqual([organization.legalName, organization.vatID, organization.email, organization.address.streetAddress, organization.address.postalCode, organization.address.addressLocality],
        ['MR software I/S', 'DK46743091', 'wp@mrsoftware.dk', 'Ceresbyen 66, st. 1.', '8000', 'Aarhus C']);
      const policy = (await get('/privacy-policy/')).body;
      assert.ok(policy.includes('MR software I/S, Ceresbyen 66, st. 1., 8000 Aarhus C') && policy.includes('DK46743091'));
      assert.equal((await get(new URL(organization.logo).pathname)).status, 200);
    } else assert.equal(data['@graph'].at(-1).itemListElement[1].item, url, path);
    if (product) for (const feature of data['@graph'][0].featureList) assert.ok(unescape(body).includes('<h3>' + feature + '</h3>'), path + ' ' + feature);
  }
  assert.deepEqual([titles.size, summaries.size], [56, 56]);
  // A page that is not there describes nothing.
  assert.doesNotMatch((await get('/unknown/', { headers: { Accept: 'text/html' } })).body, /ld\+json|og:|name="description"/);
});

test('every button to contact us leads to one form, which can only send to Saley', async t => {
  const get = await minimumSite(t);
  const saley = 'https://saley.mrsoftware.dk';
  const script = (await get('/js/contact.js')).body;
  assert.deepEqual([...script.matchAll(/https?:\/\/[^'"\s]+/g)].map(match => match[0]), [saley + '/api/enquiries']);
  // The form keeps nothing in the browser, and the pixel never gets more than the product's name.
  assert.doesNotMatch(script, /localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon|fbq|dataLayer/);
  assert.deepEqual(minimumContentSecurityPolicy.match(/connect-src ([^;]+)/)[1].split(' ').slice(0, 2), ["'self'", saley]);
  for (const path of publicLocales.map(locale => localeUrl(locale))) {
    const page = await get(path + 'contact/');
    assert.equal(page.status, 200);
    assert.equal(page.headers['content-security-policy'], minimumContentSecurityPolicy);
    assert.deepEqual([...page.body.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(match => match[1]), ['/js/consent.js', '/js/motion.js', '/js/contact.js']);
    assert.equal(page.body.match(/<form\b/g).length, 1);
    // Without its script the form cannot be sent, so nothing a visitor typed can end up in an address.
    assert.match(page.body, /<form id="enquiry"[^>]* method="post"/);
    assert.match(page.body, /<button[^>]* type="submit" disabled>/);
    assert.deepEqual([...page.body.matchAll(/<option value="([^"]*)">/g)].map(match => match[1]), ['', 'tradey', 'producey', 'shippy', 'roady']);
    assert.ok(page.body.includes(`href="${path}privacy-policy/#form"`));
    assert.match((await get(path + 'privacy-policy/')).body, /<section id="form"[^>]*>[\s\S]+saley\.mrsoftware\.dk/);
    assert.deepEqual([(await get(path + 'contact')).status, (await get(path + 'contact')).headers.location], [308, path + 'contact/']);
    const home = (await get(path)).body;
    assert.deepEqual([...home.matchAll(/href="([^"]*contact\/[^"]*)"/g)].map(match => match[1]),
      [path + 'contact/', path + 'contact/?product=roady', path + 'contact/']);
    for (const id of ['tradey', 'producey', 'shippy', 'roady']) {
      const product = await get(path + 'products/' + id + '/');
      // Shippy also offers an enquiry beside the example order.
      const contacts = [...product.body.matchAll(/href="([^"]*contact\/[^"]*)"/g)].map(match => match[1]);
      assert.deepEqual(contacts, Array(id === 'shippy' ? 3 : 2).fill(`${path}contact/?product=${id}`), id);
      assert.ok((await get(path + 'products/' + id + '/index.md')).body.includes(`(https://mrsoftware.dk${path}contact/?product=${id})`), id);
    }
  }
});

test('product pages answer in HTML and Markdown, in both languages, with the homepage\'s summary and price', async t => {
  const get = await minimumSite(t);
  const { locales } = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  for (const [locale, prefix] of [
    ['en', ''], ['da', '/da'], ['sv', '/sv'], ['nb', '/nb'], ['de', '/de'], ['fi', '/fi'], ['nl', '/nl'],
  ]) {
    const home = (await get(prefix + '/')).body;
    for (const id of ['tradey', 'producey', 'shippy', 'roady']) {
      const path = `${prefix}/products/${id}/`;
      // The card links to the page and keeps its old anchor.
      assert.match(home, new RegExp(`<li id="${id}"[^>]*>[\\s\\S]*?<h3><a href="${path}">`));
      const html = await get(path);
      assert.equal(html.headers.vary, 'Accept, Accept-Encoding');
      assert.ok(html.headers.link.startsWith(`<${path}index.md>; rel="alternate"; type="text/markdown"`));
      assert.match(html.body, new RegExp('<html lang="' + locale + '"'));
      assert.equal(html.body.match(/<h1>/g).length, 1);
      const markdown = await get(path, { headers: { Accept: 'text/markdown' } });
      assert.match(markdown.headers['content-type'], /^text\/markdown/);
      assert.match(markdown.headers['x-robots-tag'], /noindex/);
      assert.equal(markdown.body, (await get(path + 'index.md')).body);
      assert.doesNotMatch(markdown.body, /<[a-z/]/i);
      const htmlHeadings = [...html.body.matchAll(/<h2>([^<]+)<\/h2>/g)].map(match => match[1]);
      const markdownHeadings = [...markdown.body.matchAll(/^## (.+)$/gm)].map(match => match[1]);
      assert.ok(htmlHeadings.length >= 4, path);
      assert.ok(markdownHeadings.length >= 4, path);
      assert.ok(htmlHeadings.every(heading => heading.trim()), path);
      assert.ok(markdownHeadings.every(heading => heading.trim()), path);
      assert.match(html.body, /class="minimum-flow"/);
      // The bullets lead straight to the first explanation heading, with no empty picture stop in between.
      const bulletsEnd = html.body.indexOf('</ul>', html.body.indexOf('class="minimum-bullets"'));
      const firstHeading = html.body.indexOf('<h2>');
      assert.ok(bulletsEnd > 0 && firstHeading > bulletsEnd, path);
      assert.doesNotMatch(html.body.slice(bulletsEnd, firstHeading), /media-place|data-media-empty/);
      assert.ok(htmlHeadings[0].toLowerCase().includes(id), path);
      for (const body of [html.body, markdown.body]) assert.doesNotMatch(body, unfinishedMedia);
      for (const text of [locales[locale].products[id], locales[locale].pricing.intro]) {
        assert.ok(html.body.includes(text), path); assert.ok(markdown.body.includes(text), path);
      }
      const bare = await get(path.slice(0, -1) + '?utm_source=mail');
      assert.deepEqual([bare.status, bare.headers.location], [308, path + '?utm_source=mail']);
      assert.equal((await get(path, { method: 'POST' })).status, 405);
    }
  }
});

test('a published homepage text reaches the product pages, and an outage serves the bundled page', async t => {
  const snapshot = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  snapshot.locales.da.products.tradey = 'Ny <b>tekst</b> fra redaktøren.';
  snapshot.locales.da.pricing.intro = 'Ny pristekst.';
  let down = false;
  const get = await minimumSite(t, { homepage: async () => {
    if (down) throw new PublicHomeUnavailable();
    return { revision: 'r', html: 'home', markdown: 'home', catalogue: {}, snapshot };
  } });
  for (const path of ['/da/products/tradey/', '/da/products/tradey/index.md']) {
    const page = await get(path);
    assert.equal(page.headers['x-mr-home-revision'], 'r');
    assert.match(page.body, /Ny pristekst\./);
    assert.doesNotMatch(page.body, /<b>tekst/);
  }
  down = true;
  const bundled = await get('/da/products/tradey/');
  assert.deepEqual([bundled.status, bundled.headers['x-mr-home-revision']], [200, undefined]);
  assert.doesNotMatch(bundled.body, /Ny pristekst/);
});

test('the client chooses the encoding: Brotli first, gzip next, and never one it refused', () => {
  for (const [header, encoding] of [
    ['gzip, deflate, br, zstd', 'br'], ['br', 'br'], ['BR', 'br'], ['*', 'br'], ['gzip;q=0.8, br;q=0.8', 'br'],
    ['gzip', 'gzip'], ['gzip, deflate', 'gzip'], ['br;q=0.5, gzip;q=0.9', 'gzip'], ['br;q=0, gzip', 'gzip'], ['br;q=0, *', 'gzip'],
    [undefined, undefined], ['', undefined], ['identity', undefined], ['deflate, zstd', undefined],
    ['br;q=0', undefined], ['br;q=0, gzip;q=0', undefined], ['*;q=0', undefined], ['identity, gzip;q=0.5', undefined], ['br;q=x', undefined],
  ]) assert.equal(preferredEncoding(header), encoding, String(header));
});

test('text is sent compressed to a client that accepts it, and everything else stays as it is', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'public-azure-compressed-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const bundle = join(temp, 'bundle');
  await packageAzurePublic(bundle, undefined, { profile: 'minimum' });
  // Both SVG files of the site are too short to compress, so this one stands in for a longer drawing.
  await writeFile(join(bundle, 'assets/drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg">' + '<path d="M0 0h1v1z"/>'.repeat(100) + '</svg>');
  const server = createAzurePublicOrigin(bundle, { profile: 'minimum', indexPublic: true });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  // Plain HTTP: fetch() adds its own Accept-Encoding and unpacks the answer.
  const open = (path, encoding, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    request('http://127.0.0.1:' + server.address().port + path, { method,
      headers: { Host: 'mrsoftware.dk', ...(encoding === undefined ? {} : { 'Accept-Encoding': encoding }), ...headers } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks) }));
    }).on('error', reject).end(body);
  });
  const withoutDate = ({ date, ...headers }) => headers;
  const texts = [
    ['/', 'text/html; charset=utf-8'], ['/da/', 'text/html; charset=utf-8'], ['/da/index.md', 'text/markdown; charset=utf-8'],
    ['/da/products/tradey/', 'text/html; charset=utf-8'], ['/privacy-policy/', 'text/html; charset=utf-8'],
    ['/css/site.css', 'text/css; charset=utf-8'], ['/js/consent.js', 'text/javascript; charset=utf-8'],
    ['/assets/drawing.svg', 'image/svg+xml'], ['/sitemap.xml', 'application/xml; charset=utf-8'],
    ['/.well-known/agent-card.json', 'application/json'], ['/.well-known/ai-catalog.json', 'application/ai-catalog+json'],
    ['/.well-known/agent-skills/mr-software/SKILL.md', 'text/markdown; charset=utf-8'],
  ];
  const negotiated = /^\/(?:da\/)?(?:index\.md|products\/tradey\/)?$/;
  for (const [path, type] of texts) {
    const plain = await open(path);
    assert.equal(plain.status, 200, path);
    assert.equal(plain.headers['content-type'], type, path);
    assert.equal(plain.headers['content-encoding'], undefined, path);
    assert.ok(plain.bytes.length >= 1024, path + ' is long enough to compress');
    for (const [accept, encoding, unpack] of [
      ['gzip, deflate, br, zstd', 'br', brotliDecompressSync], ['gzip', 'gzip', gunzipSync], ['br;q=0, gzip', 'gzip', gunzipSync],
      ['br;q=0, gzip;q=0', undefined, bytes => bytes], ['identity', undefined, bytes => bytes],
    ]) {
      const label = path + ' ' + accept;
      // Twice: the second answer comes from the kept copy.
      for (const answer of [await open(path, accept), await open(path, accept)]) {
        assert.equal(answer.status, 200, label);
        assert.equal(answer.headers['content-encoding'], encoding, label);
        assert.deepEqual(unpack(answer.bytes), plain.bytes, label);
        if (encoding) assert.ok(answer.bytes.length < plain.bytes.length / 1.5, label);
        assert.equal(answer.headers['content-length'], String(answer.bytes.length), label);
        // Only the encoding and the length differ: the security headers, the caching rules and the index rule are the same.
        assert.deepEqual({ ...withoutDate(answer.headers), 'content-encoding': undefined, 'content-length': undefined },
          { ...withoutDate(plain.headers), 'content-encoding': undefined, 'content-length': undefined }, label);
        const head = await open(path, accept, { method: 'HEAD' });
        assert.equal(head.status, 200, label);
        assert.equal(head.bytes.length, 0, label);
        assert.deepEqual(withoutDate(head.headers), withoutDate(answer.headers), label);
      }
    }
    // A cache must keep one copy per encoding, also when it saw the uncompressed answer first.
    assert.equal(plain.headers.vary, negotiated.test(path) ? 'Accept, Accept-Encoding' : 'Accept-Encoding', path);
    assert.equal(plain.headers['content-length'], String(plain.bytes.length), path);
    assert.equal(plain.headers['content-security-policy'], minimumContentSecurityPolicy, path);
  }
  // Pictures and fonts are compressed already, and a short answer gains nothing.
  const font = (await readdir(join(bundle, 'assets/fonts'))).find(name => name.endsWith('.woff2'));
  for (const path of ['/assets/images/stories/shipment/ready.webp', '/assets/images/home/rasmus.jpg', '/assets/fonts/' + font, '/assets/images/brand/mr-mark.svg', '/health', '/robots.txt', '/css/brand-tokens.css']) {
    const answer = await open(path, 'gzip, br');
    assert.equal(answer.status, 200, path);
    assert.equal(answer.headers['content-encoding'], undefined, path);
    assert.equal(answer.headers.vary, undefined, path);
    assert.equal(answer.headers['content-length'], String(answer.bytes.length), path);
    if (/^\/(?:assets|css)\//.test(path)) assert.deepEqual(answer.bytes, await readFile(join(bundle, path)), path);
    assert.deepEqual(withoutDate((await open(path, 'gzip, br', { method: 'HEAD' })).headers), withoutDate(answer.headers), path);
  }
  // The page for an unknown address is text too. A redirect has no body.
  const missing = await open('/unknown/', 'br', { headers: { Accept: 'text/html' } });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers['content-encoding'], 'br');
  assert.match(brotliDecompressSync(missing.bytes).toString(), /<h1>[^<]+<\/h1>/);
  const moved = await open('/da/demos/shippy/', 'br');
  assert.deepEqual([moved.status, moved.headers['content-encoding'], moved.headers['content-length']], [301, undefined, '0']);
  // The agent endpoints answer as before.
  const mcp = await open('/mcp', 'br', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_products","arguments":{}}}' });
  assert.equal(mcp.status, 200);
  assert.ok(mcp.bytes.length > 1024);
  assert.equal(mcp.headers['content-encoding'], undefined);
  assert.equal(JSON.parse(mcp.bytes).id, 1);
  assert.equal((await open('/mcp', 'br', { method: 'OPTIONS' })).headers['content-length'], undefined);
});

test('the public order story uses the Shippy contact form and the same example in every representation', async t => {
  const get = await minimumSite(t);
  const css = await get('/css/mappy-order.css');
  assert.equal(css.status, 200);
  assert.doesNotMatch(css.body, /url\(|@import/i);
  for (const locale of publicLocales) {
    const home = localeHome(locale), path = home + 'products/shippy/';
    for (const suffix of ['', 'index.md']) {
      assert.ok((await get(home + suffix)).body.includes(path + '#order-map'));
      const {body} = await get(path + suffix);
      for (const label of ['MR-10482', 'Gdynia', 'Karlskrona', 'Malmö', 'Odense']) assert.ok(body.includes(label), label);
      // A language choice must not move either event into the reader's time zone.
      assert.ok(body.includes(locale === 'de' ? 'MEZ' : 'CET'));
      assert.match(body, /Gdynia[^\n]*19[.:]00/);
      assert.match(body, /Odense[^\n]*15[.:]40/);
      assert.doesNotMatch(body, /{{|organizationId|recordId|\/api\/v1\/mobility|<iframe/i);
      assert.ok(body.includes(home + 'contact/?product=shippy'));
    }
    const html = (await get(path)).body;
    assert.equal(html.match(/type="radio" name="shippy-order"/g).length, 4);
    assert.equal(html.match(/<time datetime="/g).length, 4);
    assert.deepEqual([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m=>m[1]), ['/js/consent.js','/js/motion.js']);
    assert.doesNotMatch((await get(home + 'products/tradey/')).body, /mappy-order|MR-10482/);
    assert.doesNotMatch((await get(home)).body, /mappy-order|MR-10482/);
  }
});

test('corporate preview serves only inert public layout, the exact bridge and no draft transport', async t => {
  const open=await minimumSite(t);
  for (const locale of ['da','en']) {
    const path='/cms-preview/'+locale+'/';
    const frame=await open(path);
    assert.equal(frame.status,200);
    assert.match(frame.headers['content-security-policy'],/frame-ancestors https:\/\/cms\.mrsoftware\.dk$/);
    assert.match(frame.headers['content-security-policy'],/connect-src 'none'.*form-action 'none'/);
    assert.equal(frame.headers['x-frame-options'],undefined);
    assert.equal(frame.headers['cache-control'],'private, no-store');
    assert.match(frame.headers['x-robots-tag'],/noindex/);
    assert.match(frame.body,/<meta name="mr-preview-source" content="bundled">/);
    assert.match(frame.body,/<script defer src="\/cms-preview\/bridge\.js"><\/script>/);
    assert.equal([...frame.body.matchAll(/<script\b/g)].length,1);
    assert.doesNotMatch(frame.body,/<form\b|<a\b[^>]*\bhref=|data-consent=/i);
    assert.equal(new Set([...frame.body.matchAll(/data-cms-id="([^"]+)"/g)].map(m=>m[1])).size,21);
    assert.equal((await open(path+'?draft=private')).status,404);
    // minimumSite's second argument is the actual HTTP request options, not an encoding.
    const post = await open(path,{method:'POST'});
    assert.equal(post.status,404,'preview POST must not be accepted as GET');
    const www = await open(path,{host:'www.mrsoftware.dk'});
    assert.equal(www.status,404,'preview protocol never redirects to a different origin');
    assert.equal(www.headers.location,undefined);
    assert.equal((await open(path,{host:'unrelated.example.invalid'})).status,404);
    assert.equal((await open('/cms-preview/sv/')).status,404);
    assert.doesNotMatch(post.body+www.body,/private/);
  }
  const bridge=await open('/cms-preview/bridge.js');
  assert.equal(bridge.status,200);assert.equal(bridge.headers['cache-control'],'private, no-store');
  assert.match(bridge.body,/postMessage/);
  assert.doesNotMatch(bridge.body,/localStorage|sessionStorage|fetch\(/);
  const live=await open('/');assert.match(live.body,/src="\/js\/consent\.js"/);assert.equal(live.headers['x-frame-options'],'SAMEORIGIN');
  assert.doesNotMatch(live.body,/cms-preview\/bridge/);
});


test('corporate preview labels the published, bundled, stale and unavailable public sources',async t=>{
  const snapshot=JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json',import.meta.url),'utf8'));
  let mode='published';
  const open=await minimumSite(t,{homepage:async()=>{
    if(mode==='unavailable')throw new PublicHomeUnavailable();
    if(mode==='bundled')return null;
    return {snapshot,source:mode,revision:'12345678-4321-4678-8765-123456789012'};
  }});
  for(mode of ['published','stale','bundled','unavailable']){
    const result=await open('/cms-preview/da/');
    assert.equal(result.status,200);
    assert.match(result.body,new RegExp('<meta name="mr-preview-source" content="'+mode+'">'));
    assert.equal(result.headers['cache-control'],'private, no-store');
    assert.equal(result.headers['x-mr-home-revision'],undefined);
  }
});
