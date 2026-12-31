import { SALES_VOICE_PROVIDER_PATH } from './sales-voice-contract.mjs';
import { forwardSalesVoiceCompletion, openSalesVoice, salesVoiceAvailable } from './sales-voice.mjs';
import { elevenCreative, youtubeMediaRoute } from './youtube-media.mjs';
import { inspectYouTubeVideo, youtubeRoute } from './youtube.mjs';
import { AuthyUnavailable, authyAdapter, identitySettings, signedInPerson } from './identity.mjs';
import { authPrefix, handleAuthRoute, noAccessPage, signInRedirect, wantsSignInPage } from './authy-session.mjs';
import { createStore } from './store.mjs';
import { HttpError, cvrNumber, readJson, recordId, validateAssistantFollowUp, validateCatalog, validateCustomer, validateEnquiry, validateLeadProduct, validateLeadSave, validateLeadSearch, validateOpportunity, validateQuote, validateQuoteUpdate, validateSeoPeriod, validateShopOrder, validateTodayQuery } from './validation.mjs';
import { cvrClientFromEnv } from './cvr.mjs';
import { firecrawlClientFromEnv } from './firecrawl.mjs';
import { runWebsiteCheck } from './website-check.mjs';
import { municipalityCodes } from './lead-scoring.mjs';
import { byScore, toLead, usableCompany } from './leads.mjs';
import { employeeBands, leadPresets } from '../shared/lead-presets.mjs';
import { toCsv } from './csv.mjs';
import { handleNewsletter } from './newsletter.mjs';
import { customerWorkspace, readCustomerFeatures, CustomerModuleError } from './customer-modules.mjs';
import { editorialPermissions } from '../../cms/editorial-operations.mjs';
import { canAskForPictures } from '../../cms/filey-pictures.mjs';

const productionAuthy = authyAdapter();
const companyOrigin = 'https://mrsoftware.dk';
const notFound = () => { throw new HttpError(404, 'Page or record was not found.'); };
const methodNotAllowed = () => { throw new HttpError(405, 'This request method is not supported.'); };
const configuredHost = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function protectedResponse(response, head = false) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('Referrer-Policy', 'same-origin');
  return new Response(head ? null : response.body, { status: response.status, statusText: response.statusText, headers });
}

function json(body, status = 200) {
  return protectedResponse(Response.json(body, { status }));
}

function requireJsonWrite(request, url, origin = url.origin) {
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (request.headers.get('Origin') !== origin || contentType !== 'application/json' || request.headers.get('X-Requested-With') !== 'MRSoftware') throw new HttpError(403, 'Use a same-origin JSON request to save changes.');
}

// The company site may read the public enquiry capability and submit an enquiry. Other routes stay same-origin,
// and this response must not keep Cross-Origin-Resource-Policy: same-origin.
function companyEnquiryCors(response) {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', companyOrigin);
  headers.set('Vary', 'Origin');
  headers.delete('Cross-Origin-Resource-Policy');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function allowCompanyEnquiry(request, response) {
  let path = '';
  try { path = decodeURIComponent(new URL(request.url).pathname); } catch { return response; }
  return path === '/api/enquiries' && request.method === 'POST' && request.headers.get('Origin') === companyOrigin
    ? companyEnquiryCors(response) : response;
}

const shopQuoteSecretPattern = /^[A-Za-z0-9_-]{16,200}$/;
const shopQuoteConfigured = env => typeof env.SHOP_QUOTE_SECRET === 'string' && shopQuoteSecretPattern.test(env.SHOP_QUOTE_SECRET);

async function shopQuoteAuthorized(request, secret) {
  const provided = request.headers.get('X-Shop-Quote-Secret');
  if (typeof provided !== 'string' || !shopQuoteSecretPattern.test(provided)) return false;
  const digest = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [actual, expected] = await Promise.all([digest(provided), digest(secret)]);
  const left = new Uint8Array(actual);
  const right = new Uint8Array(expected);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
  return diff === 0;
}

// Workslip is no longer a product. Every old demo, install, QR and manifest URL moves
// permanently to its customer story on the company site. The demos have no Danish pages.
const retiredWorkslipDemo = /^\/workslip(?:\/|$)/i;
const workslipStory = `${companyOrigin}/stories/the-job/`;
// An installed Workslip demo answers from its saved pages and never asks the server.
// Its next update check gets this worker, which deletes the saved example and
// unregisters, so the open page loads again and follows the redirect.
const retiredWorkslipWorker = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('mrsoftware-workslip-')) await caches.delete(name);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url).catch(() => {});
})()));
`;

function retiredWorkslipResponse(path) {
  if (path === '/workslip/sw.js') return protectedResponse(new Response(retiredWorkslipWorker, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }));
  return new Response(null, { status: 301, headers: { Location: workslipStory, 'Cache-Control': 'public, max-age=86400' } });
}

const isoToday = () => new Date().toISOString().slice(0, 10);
const bandLabels = new Map(employeeBands.map(band => [band.code, band.label]));
const productLabels = { workslip: 'Workslip', tradey: 'Tradey', shippy: 'Shippy' };
const titleCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';

function csvResponse(kind, body) {
  return protectedResponse(new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${kind}-${isoToday()}.csv"` } }));
}

const leadColumns = [
  ['Company', lead => lead.name], ['CVR', lead => lead.cvr], ['Industry code', lead => lead.industryCode], ['Industry', lead => lead.industryText],
  ['Employees', lead => bandLabels.get(lead.employees) ?? ''], ['Address', lead => lead.address], ['Postcode', lead => lead.postcode], ['City', lead => lead.city],
  ['Website', lead => lead.website], ['Phone', lead => lead.phone], ['Score', lead => lead.score], ['Reason', lead => lead.reason], ['LinkedIn search', lead => lead.linkedinUrl],
].map(([header, value]) => ({ header, value }));

const freshDays = 30;

// The monthly Firecrawl cap is a Worker secret Rasmus sets; anything but a whole number above 0
// keeps the website check off.
function monthlyCredits(env) {
  const cap = Number(env.FIRECRAWL_MONTHLY_CREDITS);
  if (typeof env.FIRECRAWL_MONTHLY_CREDITS !== 'string' || !Number.isSafeInteger(cap) || cap <= 0) throw new HttpError(503, 'Website check is not connected yet.');
  return cap;
}

export function createApplication({ authy = productionAuthy, verifyIdentity = (request, env) => authy.verify(request, identitySettings(env)), cvrClient = cvrClientFromEnv, firecrawlClient = firecrawlClientFromEnv, inspectYouTube = inspectYouTubeVideo, mediaProvider = elevenCreative, clock = () => new Date(), newsletterSender, customerFeatureReader = readCustomerFeatures, legacySales = false } = {}) {
  return {
    async fetch(request, env = {}) {
      try {
        const url = new URL(request.url);
        let path;
        try { path = decodeURIComponent(url.pathname); } catch { notFound(); }
        const privatePath = /^\/(?:api\/backoffice(?:\/|$)|backoffice(?:[/.]|$))/i.test(path);
        const privateHost = configuredHost(env.BACKOFFICE_HOST);
        const demoHost = configuredHost(env.DEMO_HOST);
        const onPrivateHost = Boolean(privateHost) && url.host === privateHost;
        const onDemoHost = Boolean(demoHost) && url.host === demoHost;
        if ((!onPrivateHost && !onDemoHost) || (privatePath && !onPrivateHost)) notFound();

        if (path === SALES_VOICE_PROVIDER_PATH) {
          if (!onDemoHost || url.protocol !== 'https:' || url.pathname !== path || url.search) notFound();
          return forwardSalesVoiceCompletion(request, env);
        }

        // Authy signs people in to the private host. Sign-in pages and the compiled
        // page code load without a session; they hold no records.
        if (onPrivateHost && path.startsWith(authPrefix)) return await handleAuthRoute(request, url, path, env, authy);
        const openOnPrivateHost = /^\/(?:_astro|assets)\//.test(path) || path === '/favicon.ico';

        let actor;
        if (onPrivateHost && !openOnPrivateHost) {
          let person;
          try { person = await signedInPerson(request, env, verifyIdentity); } catch (error) {
            if (error instanceof AuthyUnavailable) throw new HttpError(503, 'Sign-in could not be checked right now. Try again shortly.');
            throw error;
          }
          if (!person) {
            if (wantsSignInPage(request, path)) return signInRedirect(url);
            throw new HttpError(401, 'Sign in with an authorized account.');
          }
          if (!person.email) {
            if (wantsSignInPage(request, path)) return noAccessPage();
            throw new HttpError(403, 'This account cannot access backoffice.');
          }
          actor = person;
        }

        if (path === '/api/v1/features') {
          if (!onPrivateHost) notFound();
          if (request.method !== 'GET') methodNotAllowed();
          if (url.search) throw new HttpError(400, 'Workspace modules do not accept query parameters.');
          return json(await customerFeatureReader(env, request.signal));
        }

        if (path === '/api/catalog') {
          if (!onDemoHost && !legacySales) notFound();
          if (request.method !== 'GET') methodNotAllowed();
          return json({ catalog: await createStore(env.DB).catalog() });
        }

        if (path === '/api/enquiries') {
          if (!onDemoHost) notFound();
          if (request.method === 'OPTIONS') {
            if (request.headers.get('Origin') === companyOrigin && request.headers.get('Access-Control-Request-Method') === 'POST') {
              return new Response(null, { status: 204, headers: {
                'Access-Control-Allow-Origin': companyOrigin,
                'Access-Control-Allow-Methods': 'POST',
                'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
                'Vary': 'Origin',
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
              } });
            }
            methodNotAllowed();
          }
          if (request.method === 'GET') {
            if (request.headers.get('Origin') !== companyOrigin) methodNotAllowed();
            return companyEnquiryCors(json({ supportsOtherProduct: true }));
          }
          if (request.method !== 'POST') methodNotAllowed();
          const fromCompany = request.headers.get('Origin') === companyOrigin;
          requireJsonWrite(request, url, fromCompany ? companyOrigin : url.origin);
          const input = validateEnquiry(await readJson(request));
          const result = await createStore(env.DB).createEnquiry(input, request.headers.get('CF-Connecting-IP'));
          const response = json(result.receipt, result.created ? 201 : 200);
          return fromCompany ? companyEnquiryCors(response) : response;
        }

        if (path === '/api/backoffice/seo/reports') {
          if (request.method === 'POST') {
            // Saves the page rows of one period. A page saved before for the same
            // period is replaced; domain and query rows and other pages are kept.
            requireJsonWrite(request, url);
            const { start, end, rows } = validateSeoPeriod(await readJson(request), clock());
            await env.DB.batch(rows.map(row => env.DB.prepare(`
              INSERT INTO seo_search_metrics(period_start, period_end, scope, subject, clicks, impressions, ctr, position, note)
              VALUES (?, ?, 'page', ?, ?, ?, ?, ?, ?)
              ON CONFLICT(period_end, period_start, scope, subject) DO UPDATE SET
                clicks = excluded.clicks, impressions = excluded.impressions, ctr = excluded.ctr, position = excluded.position, note = excluded.note
            `).bind(start, end, row.url, row.clicks, row.impressions, row.ctr, row.position, 'Indlæst fra Pages.csv i Backoffice. Perioden er indtastet.')));
            return json({ start, end, saved: rows.length }, 201);
          }
          if (request.method !== 'GET') methodNotAllowed();
          const { results } = await env.DB.prepare(`
            WITH periods AS (
              SELECT DISTINCT period_end, period_start FROM seo_search_metrics
              ORDER BY period_end DESC, period_start DESC LIMIT 12
            )
            SELECT m.period_start AS start, m.period_end AS end, m.scope, m.subject,
                   m.clicks, m.impressions, m.ctr, m.position, m.note
            FROM seo_search_metrics m JOIN periods USING (period_end, period_start)
            ORDER BY m.period_end DESC, m.period_start DESC, m.scope, m.subject
          `).all();
          return json({ rows: results, sessionScope: actor.sub });
        }

        if (path === '/api/backoffice/session') {
          if (request.method !== 'GET') methodNotAllowed();
          return json({ email: actor.email, customerWorkspace: customerWorkspace(env), ...(legacySales && salesVoiceAvailable(env, actor.email) ? { salesVoice: true } : {}) });
        }

        if (path === '/api/backoffice/feature-flags') {
          if (request.method !== 'GET') methodNotAllowed();
          return json({
            editorial: {
              backoffice: env.CMS_BACKOFFICE_ENABLED === 'true',
              authoring: env.CMS_AUTHORING_ENABLED === 'true',
              publishing: env.CMS_PUBLISH_ENABLED === 'true',
              media: Boolean(env.EDITORIAL_CMS_MEDIA),
              pictures: canAskForPictures(env, editorialPermissions(env, actor.sub)),
              permissions: editorialPermissions(env, actor.sub),
            },
          });
        }

        const media = await youtubeMediaRoute({ request, url, path, env, actor, clock, providerFactory: mediaProvider, json, requireJsonWrite, methodNotAllowed, protect: protectedResponse });
        if (media) return media;

        const youtube = await youtubeRoute({ request, url, path, env, actor, clock, inspectYouTube, json, requireJsonWrite, methodNotAllowed });
        if (youtube) return youtube;

        const newsletter = await handleNewsletter({ request, path, env, actor, onDemoHost, requireWrite: () => requireJsonWrite(request, url), clock, send: newsletterSender, customerFeatureReader });
        if (newsletter) return actor ? protectedResponse(newsletter) : newsletter;

        // The retiring sales handlers remain available to isolated migration fixtures.
        // The deployed backoffice admits its content APIs above this boundary.
        if (onPrivateHost && !legacySales && /^\/api(?:\/|$)/i.test(path)) notFound();

        if (path === '/api/backoffice/voice/session') {
          if (request.method !== 'POST') methodNotAllowed();
          requireJsonWrite(request, url);
          const input = await readJson(request);
          if (!input || Object.keys(input).length !== 1 || !Object.hasOwn(input, 'opportunityId')) throw new HttpError(400, 'Select an opportunity.');
          const id = recordId(input.opportunityId);
          if (!salesVoiceAvailable(env, actor.email, id)) throw new HttpError(503, 'Salgsassistenten er ikke tilsluttet.');
          const opportunity = await createStore(env.DB).get('opportunities', id);
          if (env.SALES_VOICE_PILOT_OPPORTUNITY && !opportunity.title?.startsWith('[VOICE DEMO] ')) notFound();
          if (['won', 'lost'].includes(opportunity.stage)) throw new HttpError(409, 'This opportunity is closed.');
          return json(await openSalesVoice(env, actor.email, id));
        }

        if (path === '/api/backoffice/state') {
          if (request.method !== 'GET') methodNotAllowed();
          return json(await createStore(env.DB).state());
        }

        if (path === '/api/backoffice/today') {
          if (request.method !== 'GET') methodNotAllowed();
          const query = validateTodayQuery(url.searchParams);
          return json(await createStore(env.DB).today(query));
        }

        if (path === '/api/backoffice/catalog') {
          if (request.method !== 'PUT') methodNotAllowed();
          requireJsonWrite(request, url);
          const input = validateCatalog(await readJson(request));
          return json({ catalog: await createStore(env.DB).updateCatalog(input, actor) });
        }

        // Downloads as CSV for Excel. leads.csv runs the search again, with the same rules as the
        // screen; customers.csv and opportunities.csv hold up to 5,000 records each. Private notes
        // stay out of the files. Each download is recorded with its kind and row count.
        if (path === '/api/backoffice/leads.csv') {
          if (request.method !== 'GET') methodNotAllowed();
          const search = validateLeadSearch(url.searchParams);
          const found = await cvrClient(env).search({ codes: search.codes, municipalityCodes: municipalityCodes(search.regions, search.municipalities), sizes: search.sizes, limit: 100, preset: leadPresets[search.product] });
          const store = createStore(env.DB);
          const companies = found.companies.filter(usableCompany);
          const saved = await store.customersByCvr(companies.map(company => company.cvr));
          const today = isoToday();
          const leads = companies.map(company => toLead(company, search.product, saved.get(company.cvr), today)).sort(byScore);
          await store.recordExport({ kind: 'leads', count: leads.length }, actor);
          return csvResponse('leads', toCsv(leadColumns, leads));
        }

        if (path === '/api/backoffice/customers.csv' || path === '/api/backoffice/opportunities.csv') {
          if (request.method !== 'GET') methodNotAllowed();
          const kind = path.includes('customers') ? 'customers' : 'opportunities';
          const store = createStore(env.DB);
          const link = (view, id) => `https://${configuredHost(env.BACKOFFICE_HOST)}/backoffice/?view=${view}&id=${id}`;
          const customers = await store.exportRows('customers');
          let body, count;
          if (kind === 'customers') {
            const names = customer => customer.contacts.map(contact => contact.name).filter(Boolean).join(', ');
            body = toCsv([
              ['Company', customer => customer.name], ['CVR', customer => customer.cvr ?? ''], ['Contact names', names],
              ['Contact emails', customer => customer.contacts.map(contact => contact.email).filter(Boolean).join(', ')],
              ['Contact phones', customer => customer.contacts.map(contact => contact.phone).filter(Boolean).join(', ')],
              ['Record link', customer => link('customer', customer.id)],
            ].map(([header, value]) => ({ header, value })), customers);
            count = customers.length;
          } else {
            const opportunities = await store.exportRows('opportunities');
            const company = new Map(customers.map(customer => [customer.id, customer.name]));
            body = toCsv([
              ['Title', item => item.title], ['Company', item => company.get(item.customerId) ?? ''], ['Product', item => productLabels[item.product] ?? item.product],
              ['Stage', item => titleCase(item.stage)], ['Next follow-up', item => item.nextFollowUp ?? ''], ['Record link', item => link('opportunity', item.id)],
            ].map(([header, value]) => ({ header, value })), opportunities);
            count = opportunities.length;
          }
          await store.recordExport({ kind, count }, actor);
          return csvResponse(kind, body);
        }

        if (path === '/api/backoffice/leads' && request.method === 'POST') {
          requireJsonWrite(request, url);
          const input = validateLeadSave(await readJson(request));
          // CVR is asked again right before saving; protection wins over every other check.
          // Refusals are 422 so the screen shows the reason; 409 means a revision conflict there.
          const company = await cvrClient(env).company(input.cvr);
          if (!company) throw new HttpError(404, 'Company was not found in the register.');
          if (company.protected !== false) throw new HttpError(422, 'This company has asked not to receive marketing in CVR. Nothing was saved.');
          if (company.active !== true) throw new HttpError(422, 'This company is no longer active in CVR. Nothing was saved.');
          if (company.allowedForm !== true) throw new HttpError(422, 'This company form is not included in the lead finder. Nothing was saved.');
          const today = isoToday();
          const result = await createStore(env.DB).saveLead({ lead: toLead(company, input.product, null, today), product: input.product, nextFollowUp: input.nextFollowUp, today }, actor);
          return json(result, result.created ? 201 : 200);
        }

        if (path === '/api/backoffice/leads') {
          if (request.method !== 'GET') methodNotAllowed();
          const search = validateLeadSearch(url.searchParams);
          const found = await cvrClient(env).search({ codes: search.codes, municipalityCodes: municipalityCodes(search.regions, search.municipalities), sizes: search.sizes, limit: 100, preset: leadPresets[search.product] });
          const companies = found.companies.filter(usableCompany);
          const store = createStore(env.DB);
          const saved = await store.customersByCvr(companies.map(company => company.cvr));
          const today = isoToday();
          const checks = await store.websiteChecks(companies.map(company => company.cvr));
          const results = companies.map(company => ({ ...toLead(company, search.product, saved.get(company.cvr), today), websiteCheck: checks.get(company.cvr) ?? null })).sort(byScore);
          await store.recordLeadSearch({ ...search, count: results.length }, actor);
          return json({ results, search, total: found.total });
        }

        const leadDetail = /^\/api\/backoffice\/leads\/(\d{8})$/.exec(path);
        if (leadDetail) {
          if (request.method !== 'GET') methodNotAllowed();
          const product = validateLeadProduct(url.searchParams);
          const cvr = cvrNumber(leadDetail[1]);
          const company = await cvrClient(env).company(cvr);
          if (!usableCompany(company)) throw new HttpError(404, 'Company was not found in the register.');
          const store = createStore(env.DB);
          const saved = await store.customersByCvr([cvr]);
          const checks = await store.websiteChecks([cvr]);
          return json({ lead: { ...toLead(company, product, saved.get(cvr), isoToday()), websiteCheck: checks.get(cvr) ?? null } });
        }

        // The website check reads the company's own site through Firecrawl. The URL comes only
        // from CVR, protected companies are never checked, and a check younger than 30 days is
        // returned without spending credits.
        const websitePath = /^\/api\/backoffice\/leads\/(\d{8})\/website$/.exec(path);
        if (websitePath) {
          if (!['GET', 'POST'].includes(request.method)) methodNotAllowed();
          const cap = monthlyCredits(env);
          const firecrawl = firecrawlClient(env);
          const cvr = cvrNumber(websitePath[1]);
          const store = createStore(env.DB);
          if (request.method === 'GET') {
            const check = (await store.websiteChecks([cvr])).get(cvr);
            if (!check) throw new HttpError(404, 'This website has not been checked yet.');
            return json({ check });
          }
          requireJsonWrite(request, url);
          const input = await readJson(request);
          if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) throw new HttpError(400, 'The website check takes no fields.');
          const company = await cvrClient(env).company(cvr);
          if (!usableCompany(company)) throw new HttpError(404, 'Company was not found in the register.');
          const now = clock();
          const stored = (await store.websiteChecks([cvr])).get(cvr);
          if (stored && now.getTime() - Date.parse(stored.checkedAt) < freshDays * 86400000) return json({ check: stored, spent: false });
          const check = await runWebsiteCheck({ company, firecrawl, store, cap, actor, now });
          return json({ check, spent: true }, 201);
        }

        // Only the signed-in, same-origin host can submit a confirmed change.
        // The provider tool never receives this endpoint or a write credential.
        const followUp = /^\/api\/backoffice\/opportunities\/([^/]+)\/assistant-follow-up$/.exec(path);
        if (followUp) {
          if (env.SALES_ASSISTANT_ACTIONS_ENABLED !== 'true') notFound();
          if (request.method !== 'POST') methodNotAllowed();
          requireJsonWrite(request, url);
          let id;
          try { id = recordId(followUp[1]); } catch { notFound(); }
          if (env.SALES_VOICE_PILOT_OPPORTUNITY) {
            if (!salesVoiceAvailable(env, actor.email, id)) notFound();
            const pilot = await createStore(env.DB).get('opportunities', id);
            if (!pilot.title?.startsWith('[VOICE DEMO] ')) notFound();
          }
          const input = validateAssistantFollowUp(await readJson(request));
          const { id: savedId, revision, nextFollowUp } = await createStore(env.DB).setAssistantFollowUp(id, input, actor);
          return json({ item: { id: savedId, revision, nextFollowUp } });
        }

        const records = /^\/api\/backoffice\/(customers|opportunities|quotes)(?:\/([^/]+))?$/.exec(path);
        if (records) {
          const [, kind, rawId] = records;
          const store = () => createStore(env.DB);
          if (rawId) {
            let id;
            try { id = recordId(rawId); } catch { notFound(); }
            if (request.method === 'GET') return json({ item: await store().get(kind, id) });
            if (request.method !== 'PUT') methodNotAllowed();
            requireJsonWrite(request, url);
            const validate = { customers: validateCustomer, opportunities: validateOpportunity, quotes: validateQuoteUpdate }[kind];
            const input = validate(await readJson(request), true);
            return json({ item: await store().update(kind, id, input, actor) });
          }
          if (request.method !== 'POST') methodNotAllowed();
          requireJsonWrite(request, url);
          const input = await readJson(request);
          if (kind === 'customers') return json({ item: await store().createCustomer(validateCustomer(input), actor) }, 201);
          if (kind === 'opportunities') return json({ item: await store().createOpportunity(validateOpportunity(input), actor) }, 201);
          const quote = await store().createQuote(validateQuote(input), actor);
          return json({ item: quote.item }, quote.created ? 201 : 200);
        }

        // The shop calls this after a paid order. It is not a backoffice route:
        // Shoppy cannot pass Cloudflare Access, and the private host does not serve it.
        if (path === '/api/shop/quotes') {
          if (!onDemoHost) notFound();
          if (request.method !== 'POST') methodNotAllowed();
          if (!shopQuoteConfigured(env)) throw new HttpError(503, 'The shop quote is not connected yet.');
          if (!(await shopQuoteAuthorized(request, env.SHOP_QUOTE_SECRET))) throw new HttpError(401, 'The shop quote request was not recognized.');
          const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
          if (contentType !== 'application/json') throw new HttpError(400, 'Use a JSON request.');
          const order = validateShopOrder(await readJson(request));
          const saved = await createStore(env.DB).createShopOrder(order, clock());
          return json({ quoteId: saved.quoteId, created: saved.created }, saved.created ? 201 : 200);
        }

        if (/^\/api(?:\/|$)/i.test(path)) notFound();
        if (!['GET', 'HEAD'].includes(request.method)) methodNotAllowed();
        if (onDemoHost && retiredWorkslipDemo.test(path)) {
          const retired = retiredWorkslipResponse(path);
          return request.method === 'HEAD' ? new Response(null, { status: retired.status, headers: retired.headers }) : retired;
        }
        if (onPrivateHost && !legacySales) {
          if (path !== '/' && !/^\/(?:backoffice|assets|_astro)(?:\/|$)/.test(path) && path !== '/favicon.ico') notFound();
          if (['/', '/backoffice', '/backoffice/'].includes(path) && url.searchParams.has('view'))
            return protectedResponse(Response.redirect(new URL('/backoffice/', url), 307), request.method === 'HEAD');
        }
        if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') throw new HttpError(503, 'Site assets are unavailable. Please try again later.');
        const response = await env.ASSETS.fetch(request);
        if (onPrivateHost) {
          const page = protectedResponse(response, request.method === 'HEAD');
          if (typeof HTMLRewriter !== 'undefined' && privatePath && request.method === 'GET' && page.ok && page.headers.get('Content-Type')?.startsWith('text/html') &&
              env.CMS_BACKOFFICE_ENABLED === 'true' && editorialPermissions(env, actor.sub).length) {
            for (const header of ['Content-Length', 'ETag', 'Last-Modified']) page.headers.delete(header);
            return new HTMLRewriter().on('[data-website-editorial]', {
              element(link) { link.removeAttribute('hidden'); },
            }).transform(page);
          }
          return page;
        }
        return request.method === 'HEAD' ? new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers }) : response;
      } catch (error) {
        const status = error instanceof HttpError ? error.status : 503;
        let response = json({ error: error instanceof HttpError ? error.message : 'Sales storage is unavailable. Please try again later.',
          ...(error instanceof CustomerModuleError ? { code: error.code, ...(error.unsent ? { unsent: error.unsent } : {}) } : {}) }, status);
        if (status === 429) response.headers.set('Retry-After', '3600');
        if (request.method === 'HEAD') response = protectedResponse(response, true);
        return allowCompanyEnquiry(request, response);
      }
    },
  };
}
