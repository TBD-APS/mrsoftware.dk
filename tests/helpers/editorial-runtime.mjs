import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const backoffice = 'https://backoffice.mrsoftware.dk';
export const company = 'https://mrsoftware.dk';
export const editorialDocument = { scope: { product: 'website', tenant: 'mr-software', site: 'company' }, entry: 'home-hero' };
export const baselineHero = {
  da: { kind: 'hero', heading: 'Spar tid i', emphasis: 'forsyningskæden.', cta: { label: 'Bed om en gennemgang', path: '/da/contact/#book-demo' } },
  en: { kind: 'hero', heading: 'Save time across', emphasis: 'your supply chain.', cta: { label: 'Request a walkthrough', path: '/contact/#book-demo' } },
};
export const withHeroHeading = heading => ({ ...baselineHero, da: { ...baselineHero.da, heading } });

// Backoffice trusts Authy. The CMS roles name Entra object IDs (Authy `sub`); these
// synthetic ones exist only in tests. The editors are deliberately not on
// BACKOFFICE_PEOPLE (the sales list): the CMS admits them by subject alone, while the
// one person on the sales list has no CMS role.
const authy = 'https://authy.mrsoftware.dk';
export const editorialClientId = '11111111-2222-4333-8444-555555555555';
export const editorialMcpClientId = '11111111-2222-4333-8444-555555555556';
export const subjects = {
  'site-editor': '00000000-0000-4000-8000-0000000000e1',
  'site-publisher': '00000000-0000-4000-8000-0000000000e2',
  'other-publisher': '00000000-0000-4000-8000-0000000000e3',
  'sales-only': '00000000-0000-4000-8000-0000000000e4',
};
// A browser sends the session cookie; an MCP client sends the token as a Bearer header.
export const signedIn = (jwt, transport = 'cookie') => {
  if (!jwt) return {};
  return transport === 'bearer' ? { Authorization: `Bearer ${jwt}` } : { Cookie: `__Host-mr-backoffice=${jwt}` };
};

async function bundle(source) {
  const { outputFiles } = await build({
    stdin: { contents: source, resolveDir: root }, bundle: true, format: 'esm', platform: 'browser', write: false,
    loader: { '.html': 'text' }, external: ['node:crypto'],
    plugins: [{ name: 'synthetic-private-inputs', setup(builder) {
      builder.onResolve({ filter: /(?:private-dashboard|commercial-asset-policy)\.json$/ }, ({ path }) => ({ path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
        contents: path.includes('private-dashboard') ? '{"kind":"private-snapshot","files":{}}' : '{"protectedAssets":[]}',
        loader: 'json',
      }));
    } }],
  });
  return outputFiles[0].text;
}

export async function startEditorialRuntime(t, { translator, queueTransport, homeCatalogue, pictures } = {}) {
  const [publicScript, privateScript, { privateKey, publicKey }] = await Promise.all([
    bundle(`
      import app from './worker.mjs';
      import da from './da/index.html';
      import en from './index.html';
      import choicesDa from './da/stories/the-choices/index.html';
      import choicesEn from './stories/the-choices/index.html';
      const pages = {
        '/': en, '/da/': da,
        '/stories/the-choices/': choicesEn, '/da/stories/the-choices/': choicesDa,
      };
      export default {
        fetch(request, env, context) {
          const enabled = request.headers.get('X-Fixture-Mode') !== 'disabled';
          const offline = request.headers.get('X-Fixture-Mode') === 'offline';
          return app.fetch(request, { ...env,
            CMS_PUBLIC_ENABLED: enabled ? env.CMS_PUBLIC_ENABLED : undefined,
            EDITORIAL_CMS: { withSession(key) {
              if (offline || key !== 'first-primary') throw new Error('No authoritative read');
              return env.EDITORIAL_CMS.withSession(key);
            } },
            ASSETS: { fetch(source) {
              const path = new URL(source.url).pathname;
              if (!Object.hasOwn(pages, path)) return new Response(null, { status: 404 });
              const headers = { 'Content-Type': 'text/html; charset=utf-8', ETag: '"bundled"' };
              if (source.headers.get('If-None-Match') === '"bundled"') return new Response(null, { status: 304, headers });
              return new Response(source.method === 'HEAD' ? null : pages[path], { headers });
            } },
          }, context);
        },
      };
    `),
    bundle(`
      import app from './commercial/worker.mjs';
      export default {
        fetch(request, env, context) {
          const mode = request.headers.get('X-Fixture-Mode');
          // Miniflare validates the proxy request's Origin before invoking the Worker.
          const origin = request.headers.get('X-Fixture-Origin');
          const headers = new Headers(request.headers);
          if (origin) headers.set('Origin', origin);
          headers.delete('X-Fixture-Origin');
          const settings = {
            disabled: { CMS_BACKOFFICE_ENABLED: undefined },
            'mcp-oauth': { CMS_MCP_AUTHY_CLIENT_ID: '${editorialMcpClientId}' },
            'mcp-oauth-invalid': { CMS_MCP_AUTHY_CLIENT_ID: '${editorialClientId}' },
            'draft-off': { CMS_AUTHORING_ENABLED: undefined },
            'translation-off': { CMS_TRANSLATION_TOKEN: undefined },
            'filey-off': { CMS_FILEY_MACHINE_CLIENT_ID: undefined, CMS_FILEY_AUDIENCE: undefined, CMS_FILEY_CONNECTION_ID: undefined },
            'filey-partial': { CMS_FILEY_CONNECTION_ID: undefined },
            'media-off': { EDITORIAL_CMS_MEDIA: undefined },
            'publish-off': { CMS_PUBLISH_ENABLED: undefined },
            'role-removed': { CMS_PUBLISHER_SUBJECTS: '${subjects['other-publisher']}' },
            offline: { EDITORIAL_CMS: undefined },
          };
          const assets = { fetch(source) {
            const path = new URL(source.url).pathname;
            if (path !== '/backoffice/cms/live/templates/home-page/fields.json') {
              return new Response(null, { status: 404 });
            }
            if (env.CMS_FIXTURE_HOME_CATALOGUE) {
              return new Response(env.CMS_FIXTURE_HOME_CATALOGUE, { headers: { 'Content-Type': 'application/json' } });
            }
            // A short catalogue of two homepage headings, enough for the field tests.
            return Response.json({
              paths: { da: '/da/', en: '/' },
              fields: {
                da: [{ id: 'stories-heading', text: 'Fire arbejdsdage og valgene bag dem.' }, { id: 'integrations-heading', text: 'Behold de systemer, der allerede virker.' }],
                en: [{ id: 'stories-heading', text: 'Four working days, and the choices behind them.' }, { id: 'integrations-heading', text: 'Keep the systems that already work.' }],
              },
            });
          } };
          return app.fetch(new Request(request, { headers }), { ...env, ASSETS: assets, ...settings[mode] }, context);
        },
      };
    `),
    generateKeyPair('RS256'),
  ]);
  const jwk = { ...await exportJWK(publicKey), alg: 'RS256', kid: 'cms-fixture' };
  // Synthetic Authy: published keys, and an introspection that is active for tokens it
  // issued and has not revoked. `offline` makes it answer 503 Service Unavailable.
  const issued = new Set();
  const authyState = { offline: false, revoked: new Set(), introspections: [] };
  const settings = {
    BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', DEMO_HOST: 'demos.mrsoftware.dk',
    AUTHY_CLIENT_ID: editorialClientId, BACKOFFICE_PEOPLE: `${subjects['sales-only']}=sales-only@example.test`,
    CMS_EDITOR_SUBJECTS: subjects['site-editor'],
    CMS_PUBLISHER_SUBJECTS: `${subjects['site-publisher']},${subjects['other-publisher'].toUpperCase()}`, CMS_CONFIRMATION_KEY: '01'.repeat(32),
    CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_PUBLISH_ENABLED: 'true',
    ...pictures?.settings,
    ...(homeCatalogue && { CMS_FIXTURE_HOME_CATALOGUE: JSON.stringify(homeCatalogue) }),
  };
  const base = { modules: true, d1Databases: { EDITORIAL_CMS: 'synthetic-editorial-only' },
    r2Buckets: { EDITORIAL_CMS_MEDIA: 'synthetic-editorial-media' } };
  const translationOrigin = 'https://translation.example.test';
  const translationToken = 'cms-translation-fixture';
  const privateNames = ['authoring', 'second-authoring'];
  const publicNames = ['reader-a', 'reader-b', 'reader-cold'];
  const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [
    ...privateNames.map(name => ({
      ...base, name, script: privateScript, compatibilityDate: '2026-10-23',
      bindings: { ...settings, ...(translator && { CMS_TRANSLATION_ORIGIN: translationOrigin, CMS_TRANSLATION_TOKEN: translationToken }), ...(queueTransport && { CMS_ARGOS_QUEUE_ENABLED: 'true', CMS_ARGOS_CLIENT_ID: '22222222-3333-4444-5555-666666666666', CMS_ARGOS_CLIENT_SECRET: 'cms-argos-fixture' }) },
      compatibilityFlags: ['nodejs_compat'],
      outboundService: request => {
        if (queueTransport && (/^https:\/\/(login\.microsoftonline\.com|stargoscmsp103ca4\.queue\.core\.windows\.net)\//.test(request.url))) return queueTransport(request);
        if (translator && request.url === `${translationOrigin}/v1/translate`) {
          assert.equal(request.headers.get('Authorization'), `Bearer ${translationToken}`);
          return translator(request);
        }
        if (pictures && /^https:\/\/(authy\.mrsoftware\.dk\/token$|filey\.mrsoftware\.dk\/)/.test(request.url)) return pictures.transport(request);
        if (authyState.offline) return new Response('Authy is unavailable', { status: 503 });
        if (request.url === `${authy}/.well-known/jwks.json`) return Response.json({ keys: [jwk] });
        assert.equal(request.url, `${authy}/introspect`);
        assert.equal(request.method, 'POST');
        return request.text().then(body => {
          const form = new URLSearchParams(body);
          const token = form.get('token');
          authyState.introspections.push(token);
          return Response.json({ active: [editorialClientId, editorialMcpClientId].includes(form.get('client_id')) && issued.has(token) && !authyState.revoked.has(token) });
        });
      },
    })),
    ...publicNames.map(name => ({
      ...base, name, script: publicScript, compatibilityDate: '2026-09-02', bindings: { CMS_PUBLIC_ENABLED: 'true' },
    })),
  ] }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('EDITORIAL_CMS', 'authoring');
  const migration = await readFile(new URL('../../cms/migrations/0001_editorial_documents.sql', import.meta.url), 'utf8');
  await db.prepare(migration).run();
  const ledger = await readFile(new URL('../../cms/migrations/0002_editorial_translation_jobs.sql', import.meta.url), 'utf8');
  const localeDrafts = await readFile(new URL('../../cms/migrations/0003_editorial_locale_drafts.sql', import.meta.url), 'utf8');
  for (const statement of (ledger + localeDrafts).split(';').map(text => text.trim()).filter(Boolean)) await db.prepare(statement).run();
  const workers = new Map(await Promise.all([...privateNames, ...publicNames].map(async name => [name, await runtime.getWorker(name)])));
  // `name` is a role from `subjects`. `audience` signs for another Authy client.
  const issueJwt = async (name, { audience = editorialClientId, ...claims } = {}) => {
    const token = await new SignJWT({ authy_access_version: 1, ...claims }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
      .setSubject(subjects[name] ?? name).setIssuer(authy).setAudience(audience).setIssuedAt().setExpirationTime('15m').sign(privateKey);
    issued.add(token);
    return token;
  };
  return { workers, issueJwt, db, authy: authyState };
}
