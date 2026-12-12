import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
export const productionOwner = '00000000-0000-4000-8000-0000000000a1';
export const productionClientId = '11111111-2222-4333-8444-555555555555';
const authy = 'https://authy.mrsoftware.dk';

// The bundled Worker talks to a synthetic Authy: its published keys and an introspection
// answer the test controls (`active`). Every other outbound request is refused.
export async function productionCommercial(t, { people = `${productionOwner}=owner@example.test`, bindings = {}, outbound, editorial = false, serviceBindings, active = () => true } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'commercial-worker-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const configPath = path.join(root, 'wrangler.commercial.jsonc');
  const childEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
  for (const name of ['NO_COLOR', 'FORCE_COLOR', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL']) delete childEnv[name];
  execFileSync(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'deploy', '--dry-run', '--config', configPath, '--outdir', path.join(directory, 'bundle'), '--experimental-provision=false'], { cwd: root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  const script = (await readdir(path.join(directory, 'bundle'))).find(name => name.endsWith('.js'));
  const { workerOptions } = unstable_getMiniflareWorkerOptions(configPath);
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), alg: 'RS256', kid: 'production-test' };
  const introspections = [];
  const outboundService = async request => {
    if (request.url === `${authy}/.well-known/jwks.json`) return Response.json({ keys: [jwk] });
    if (request.url === `${authy}/introspect` && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      introspections.push(form.get('token'));
      return Response.json({ active: form.get('client_id') === productionClientId && await active(form.get('token')) });
    }
    if (outbound) return outbound(request);
    throw Error('Unexpected production-test network request');
  };
  const settings = { DEMO_HOST: 'demos.mrsoftware.dk', BACKOFFICE_HOST: 'backoffice.mrsoftware.dk', AUTHY_CLIENT_ID: productionClientId, BACKOFFICE_PEOPLE: people, ...bindings };
  const d1Databases = editorial ? ['DB', 'EDITORIAL_CMS'] : ['DB'];
  const mf = new Miniflare(convertV4MiniflareOptions({ rootPath: path.join(directory, 'bundle'), compatibilityDate: workerOptions.compatibilityDate, assets: workerOptions.assets, scriptPath: path.join(directory, 'bundle', script), modules: true, bindings: settings, outboundService, d1Databases,
    ...(editorial && { r2Buckets: ['EDITORIAL_CMS_MEDIA'] }), serviceBindings }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const migrations = path.join(root, 'commercial/migrations');
  for (const file of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    const sql = (await readFile(path.join(migrations, file), 'utf8')).replace(/^--.*$/gm, '');
    await db.batch(sql.split(';').map(s => s.trim()).filter(Boolean).map(s => db.prepare(s)));
  }
  if (editorial) {
    const cms = await mf.getD1Database('EDITORIAL_CMS');
    const directory = path.join(root, 'cms/migrations');
    for (const migration of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
      const sql = await readFile(path.join(directory, migration), 'utf8');
      for (const statement of sql.split(';').map(part => part.trim()).filter(Boolean)) await cms.prepare(statement).run();
    }
  }
  const token = (claims = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: authy, aud: productionClientId, sub: productionOwner, iat: now, exp: now + 900, authy_access_version: 1, ...claims }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(privateKey);
  };
  // A browser sends the session cookie; `bearer: true` sends the token like an API client.
  const request = (route, { host = settings.DEMO_HOST, jwt, bearer = false, method = 'GET', headers = {} } = {}) => mf.dispatchFetch(`https://${host}${route}`, {
    method, redirect: 'manual',
    headers: { ...(jwt && (bearer ? { Authorization: `Bearer ${jwt}` } : { Cookie: `__Host-mr-backoffice=${jwt}` })), ...headers },
  });
  return { mf, db, token, introspections, request };
}
