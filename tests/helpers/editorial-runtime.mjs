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

export async function startEditorialRuntime(t, { translator, queueTransport } = {}) {
  const [publicScript, privateScript, { privateKey, publicKey }] = await Promise.all([
    bundle(`
      import app from './worker.mjs';
      import da from './da/index.html';
      import en from './index.html';
      import workslipEn from './products/workslip/index.html';
      import workslipDa from './da/products/workslip/index.html';
      import choicesDa from './da/stories/the-choices/index.html';
      import choicesEn from './stories/the-choices/index.html';
      const pages = {
        '/': en, '/da/': da,
        '/products/workslip/': workslipEn, '/da/products/workslip/': workslipDa,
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
            'draft-off': { CMS_AUTHORING_ENABLED: undefined },
            'translation-off': { CMS_TRANSLATION_TOKEN: undefined },
            'publish-off': { CMS_PUBLISH_ENABLED: undefined },
            'role-removed': { CMS_PUBLISHER_SUBJECTS: 'other-publisher' },
            offline: { EDITORIAL_CMS: undefined },
          };
          const assets = { fetch(source) {
            if (new URL(source.url).pathname !== '/backoffice/cms/live/templates/workslip-page/fields.json') {
              return new Response(null, { status: 404 });
            }
            return Response.json({
              paths: { da: '/da/products/workslip/', en: '/products/workslip/' },
              fields: {
                da: [{ id: 'hero-heading', text: 'Registrér arbejdet på stedet.' }, { id: 'features-heading', text: 'Sagen, fra arbejdssted til kontor.' }],
                en: [{ id: 'hero-heading', text: 'Record work on site.' }, { id: 'features-heading', text: 'The job record, from field to office.' }],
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
  const settings = {
    BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', DEMO_HOST: 'demos.mrsoftware.dk',
    ACCESS_ISSUER: 'https://cms-fixture.cloudflareaccess.com', ACCESS_AUDIENCE: 'cms-backoffice-fixture',
    ALLOWED_EMAILS: 'sales-only@example.test', CMS_EDITOR_SUBJECTS: 'site-editor',
    CMS_PUBLISHER_SUBJECTS: 'site-publisher,other-publisher', CMS_CONFIRMATION_KEY: '01'.repeat(32),
    CMS_BACKOFFICE_ENABLED: 'true', CMS_AUTHORING_ENABLED: 'true', CMS_PUBLISH_ENABLED: 'true',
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
        assert.equal(request.url, `${settings.ACCESS_ISSUER}/cdn-cgi/access/certs`);
        return Response.json({ keys: [jwk] });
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
  for (const statement of ledger.split(';').map(text => text.trim()).filter(Boolean)) await db.prepare(statement).run();
  const workers = new Map(await Promise.all([...privateNames, ...publicNames].map(async name => [name, await runtime.getWorker(name)])));
  const issueJwt = (subject, claims = {}) => new SignJWT({
    email: `${subject}@example.test`, ...claims,
  }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).setSubject(subject).setIssuer(settings.ACCESS_ISSUER)
    .setAudience(claims.audience ?? settings.ACCESS_AUDIENCE).setIssuedAt().setExpirationTime('15m').sign(privateKey);
  return { workers, issueJwt };
}
