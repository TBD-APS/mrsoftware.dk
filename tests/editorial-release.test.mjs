import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { commercialAccount, commercialPreflight } from '../tools/commercial-release-config.mjs';
import { deployCommercial } from '../tools/deploy-commercial.mjs';
import { deployProduction, websiteReleaseConfig } from '../tools/deploy-production.mjs';
import { configureEditorialRelease, verifyEditorialUpload } from '../tools/editorial-release-config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const editorialId = '33333333-3333-4333-8333-333333333333';
const salesId = '44444444-4444-4444-8444-444444444444';
// Synthetic Authy client and Entra object IDs; they exist only in tests.
const clientId = '55555555-5555-4555-8555-555555555555';
const editorSubject = '66666666-6666-4666-8666-666666666661';
const publisherSubject = '66666666-6666-4666-8666-666666666662';
const authy = 'https://authy.mrsoftware.dk';
const previous = '11111111-1111-4111-8111-111111111111';
const next = '22222222-2222-4222-8222-222222222222';
const editorial = { name: 'EDITORIAL_CMS', type: 'd1', id: editorialId };
const secret = { name: 'CMS_CONFIRMATION_KEY', type: 'secret_text' };
const translationOrigin = 'https://translation.example.test';
const picturesSecret = { name: 'CMS_FILEY_PRIVATE_JWK', type: 'secret_text' };
const translationSecret = { name: 'CMS_TRANSLATION_TOKEN', type: 'secret_text' };
const env = {
  GITHUB_ACTIONS: 'true', GITHUB_SHA: 'a'.repeat(40), APP_VERSION: '1.2.3', DASHBOARD_SNAPSHOT_DIR: '/synthetic/only', DASHBOARD_AUTHY_CLIENT_ID: '99999999-8888-4777-8666-555555555555',
  CLOUDFLARE_ACCOUNT_ID: commercialAccount, CLOUDFLARE_API_TOKEN: 'synthetic-token',
  COMMERCIAL_D1_DATABASE_ID: salesId, COMMERCIAL_RELEASE_MODE: 'update',
  COMMERCIAL_AUTHY_CLIENT_ID: clientId, COMMERCIAL_BACKOFFICE_PEOPLE: `${editorSubject}=owner@synthetic-company.dk`,
};
const optIn = {
  ...env, EDITORIAL_CMS_D1_DATABASE_ID: editorialId, CMS_PUBLIC_ENABLED: 'true', CMS_BACKOFFICE_ENABLED: 'true',
  CMS_AUTHORING_ENABLED: 'true', CMS_PUBLISH_ENABLED: 'true', CMS_EDITOR_SUBJECTS: editorSubject, CMS_PUBLISHER_SUBJECTS: publisherSubject,
};
const deployments = [{ id: 'previous', versions: [{ version_id: previous, percentage: 100 }] }];
const salesTables = ['sales_catalog', 'sales_customers', 'sales_events', 'sales_enquiries', 'sales_enquiry_limits', 'sales_opportunities', 'sales_quotes', 'sales_quote_receipts', 'sales_shop_orders', 'sales_website_checks', 'sales_firecrawl_usage', 'sales_youtube_drafts', 'newsletter_campaigns', 'newsletter_subscribers', 'seo_search_metrics'];

function provider({ peer = [editorial], signingSecret = secret, translation = false, pictures = false, oauth = false, database = { uuid: editorialId, name: 'mrsoftware-editorial' }, migrated = true } = {}) {
  return async (url, options) => {
    // Authy's public discovery; the Cloudflare token never travels there.
    if ([`${authy}/.well-known/openid-configuration`, `${authy}/.well-known/oauth-authorization-server`].includes(url)) {
      assert.equal(options.method, 'GET');
      assert.equal(new Headers(options.headers).get('Authorization'), null);
      if (url.endsWith('oauth-authorization-server') && !oauth) return new Response(null, { status: 404 });
      return Response.json({ issuer: authy, authorization_endpoint: `${authy}/authorize`, token_endpoint: `${authy}/token`,
        jwks_uri: `${authy}/.well-known/jwks.json`, code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
        ...(url.endsWith('oauth-authorization-server') && typeof oauth === 'object' ? oauth : {}) });
    }
    const target = new URL(url);
    assert.equal(target.origin, 'https://api.cloudflare.com');
    const endpoint = target.pathname.replace(`/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/`, '');
    const evidence = {
      [`d1/database/${editorialId}`]: database,
      [`d1/database/${editorialId}/query`]: [{ success: true, results: migrated ? [{ name: 'editorial_documents_v1' }] : [] }],
      [`d1/database/${salesId}`]: { uuid: salesId, name: 'mrsoftware-sales' },
      [`d1/database/${salesId}/query`]: [{ success: true, results: salesTables.map(name => ({ name })) }],
      'workers/scripts/mrsoftware-commercial/settings': { bindings: [
        { name: 'DB', type: 'd1', id: salesId }, { name: 'DEMO_HOST', text: 'demos.mrsoftware.dk' },
        { name: 'BACKOFFICE_HOST', text: 'backoffice.mrsoftware.dk' }, ...(signingSecret ? [signingSecret] : []),
        ...(translation ? [translationSecret] : []), ...(pictures ? [picturesSecret] : []),
      ] },
    };
    if (endpoint.endsWith('/query')) {
      assert.equal(options.method, 'POST');
      assert.match(JSON.parse(options.body).sql, /^SELECT name FROM sqlite_schema /);
    } else assert.equal(options.method, 'GET');
    if (endpoint.endsWith('/deployments')) return Response.json({ success: true, result: { deployments } });
    if (endpoint.endsWith(`/versions/${previous}`)) return Response.json({ success: true, result: { id: previous, resources: { bindings: peer } } });
    assert.ok(Object.hasOwn(evidence, endpoint), `Unexpected provider call to ${endpoint}`);
    return Response.json({ success: true, result: evidence[endpoint] });
  };
}

const configure = {
  public: (settings, request) => websiteReleaseConfig(settings, { request }),
  private: async (settings, request) => (await commercialPreflight(settings, { request })).config,
};
const environmentVars = config => Object.fromEntries(Object.entries(config.vars).filter(([name]) => name.startsWith('CMS_')));

test('unconfigured releases explicitly turn CMS off while keeping the existing databases', async () => {
  const website = await configure.public(env, () => assert.fail('An off website release makes no CMS provider reads'));
  const commercial = await configure.private(env, provider({ signingSecret: null, peer: [] }));
  assert.deepEqual(environmentVars(website), { CMS_PUBLIC_ENABLED: 'false' });
  assert.deepEqual(environmentVars(commercial), {
    CMS_BACKOFFICE_ENABLED: 'false', CMS_AUTHORING_ENABLED: 'false', CMS_PUBLISH_ENABLED: 'false',
    CMS_EDITOR_SUBJECTS: '', CMS_PUBLISHER_SUBJECTS: '',
  });
  assert.deepEqual(website.d1_databases.map(binding => binding.binding), ['ELEVENLABS_INBOX']);
  assert.deepEqual(commercial.d1_databases.map(binding => binding.binding), ['DB']);
  assert.equal(commercial.secrets, undefined);
});

test('the owner workflows carry the shared D1 input and only their own CMS settings', async () => {
  const privateVariables = ['CMS_BACKOFFICE_ENABLED', 'CMS_MCP_AUTHY_CLIENT_ID', 'CMS_AUTHORING_ENABLED', 'CMS_PUBLISH_ENABLED', 'CMS_ARGOS_QUEUE_ENABLED', 'CMS_ARGOS_CLIENT_ID', 'CMS_TRANSLATION_ORIGIN', 'CMS_FILEY_MACHINE_CLIENT_ID', 'CMS_FILEY_AUDIENCE', 'CMS_FILEY_CONNECTION_ID', 'CMS_EDITOR_SUBJECTS', 'CMS_PUBLISHER_SUBJECTS'];
  for (const [file, variables] of [
    ['deploy.yml', ['CMS_PUBLIC_ENABLED']],
    ['deploy-commercial.yml', privateVariables],
    ['release-commercial-shared.yml', privateVariables],
  ]) {
    const workflow = await readFile(path.join(root, '.github/workflows', file), 'utf8');
    const cms = [...workflow.matchAll(/^ +((?:EDITORIAL_CMS|CMS)_\w+): \$\{\{ vars\.(\w+) \}\}$/gm)].map(([, name, variable]) => {
      assert.equal(name, variable);
      return name;
    });
    assert.deepEqual(cms, ['EDITORIAL_CMS_D1_DATABASE_ID', 'EDITORIAL_CMS_MEDIA_BUCKET', ...variables]);
    assert.doesNotMatch(workflow, /CMS_CONFIRMATION_KEY|CMS_TRANSLATION_TOKEN|CMS_ARGOS_CLIENT_SECRET|CMS_FILEY_PRIVATE_JWK/);
  }
});

const chatGpt = {
  authorization_response_iss_parameter_supported: true,
  registration_endpoint: `${authy}/oauth/register/cms-chatgpt`,
  mrsoftware_cms_client: {
    client_id: '3964e196-8c8c-438b-894f-fa73c6d2da69', resource: 'https://backoffice.mrsoftware.dk/mcp/cms',
    redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  },
};
const chatGptBinding = { name: 'CMS_MCP_AUTHY_CLIENT_ID', type: 'plain_text', text: chatGpt.mrsoftware_cms_client.client_id };

test('only an explicit commercial update can enroll the reviewed ChatGPT profile', async () => {
  const workflow = await readFile(path.join(root, '.github/workflows/deploy-commercial.yml'), 'utf8');
  assert.match(workflow, /cms_mcp_mode:[\s\S]*?default: preserve\s+type: choice\s+options: \[preserve, chatgpt, disable\]/);
  assert.ok(workflow.includes('COMMERCIAL_CMS_MCP_MODE: ${{ inputs.cms_mcp_mode }}'));
  const settings = { ...optIn, COMMERCIAL_CMS_MCP_MODE: 'chatgpt' };
  const request = provider({ oauth: chatGpt });
  assert.equal((await configure.public(settings, request)).vars.CMS_MCP_AUTHY_CLIENT_ID, undefined);
  assert.equal((await configure.private(optIn, request)).vars.CMS_MCP_AUTHY_CLIENT_ID, undefined);
  assert.equal((await configure.private(settings, request)).vars.CMS_MCP_AUTHY_CLIENT_ID, chatGptBinding.text);
  const padded = { ...optIn, CMS_MCP_AUTHY_CLIENT_ID: ' ' + chatGptBinding.text.toUpperCase() + ' ' };
  assert.equal((await configure.private(padded, request)).vars.CMS_MCP_AUTHY_CLIENT_ID, chatGptBinding.text);
  await assert.rejects(configure.private({ ...optIn, CMS_MCP_AUTHY_CLIENT_ID: 'bad' }, request), /valid registered CMS/);
  await assert.rejects(configure.private({ ...env, COMMERCIAL_CMS_MCP_MODE: 'chatgpt' }, request), /distinct registered/);
  await assert.rejects(configure.private({ ...settings, COMMERCIAL_CMS_MCP_MODE: 'other' }, request), /supported CMS connector mode/);
  await assert.rejects(configure.private({ ...settings, CMS_MCP_AUTHY_CLIENT_ID: clientId }, request), /conflict/);
  await assert.rejects(configure.private({ ...settings, COMMERCIAL_AUTHY_CLIENT_ID: chatGptBinding.text }, request), /distinct registered/);
  for (const oauth of [
    true, { ...chatGpt, authorization_response_iss_parameter_supported: false },
    { ...chatGpt, registration_endpoint: 'https://other.example/register' },
    ...[{ client_id: clientId }, { resource: 'https://other.example/mcp/cms' }, { redirect_uri: 'https://chatgpt.com/connector/oauth/*' }]
      .map(change => ({ ...chatGpt, mrsoftware_cms_client: { ...chatGpt.mrsoftware_cms_client, ...change } })),
  ]) await assert.rejects(configure.private(settings, provider({ oauth })), /reviewed ChatGPT/);
});

test('follow-up releases preserve the serving ChatGPT binding until explicit removal and reject conflicting evidence', async () => {
  const live = provider({ oauth: chatGpt, peer: [editorial, chatGptBinding] });
  assert.equal((await configure.private(optIn, live)).vars.CMS_MCP_AUTHY_CLIENT_ID, chatGptBinding.text);
  await assert.rejects(configure.private(optIn, provider({ peer: [editorial, chatGptBinding] })), /OAuth metadata/);
  await assert.rejects(configure.private(optIn, provider({ peer: [editorial, chatGptBinding, chatGptBinding] })), /Cannot verify/);
  const other = { ...chatGptBinding, text: clientId };
  await assert.rejects(configure.private({ ...optIn, COMMERCIAL_CMS_MCP_MODE: 'chatgpt' }, provider({ peer: [editorial, other] })), /conflict/);
  const remove = { ...optIn, COMMERCIAL_CMS_MCP_MODE: 'disable' };
  await assert.rejects(configure.private({ ...remove, CMS_MCP_AUTHY_CLIENT_ID: clientId }, live), /Cannot disable/);
  const disabled = await configure.private(remove, provider({ peer: [editorial, chatGptBinding] }));
  assert.equal(disabled.vars.CMS_MCP_AUTHY_CLIENT_ID, undefined);
  assert.throws(() => verifyEditorialUpload(disabled, { resources: { bindings: [chatGptBinding] } }), /expected to be disabled/);
  const split = '54321000-4321-4543-8543-432154321000';
  const splitRequest = async (url, options) => {
    if (url.endsWith('/mrsoftware-commercial/deployments')) return Response.json({ success: true, result: { deployments: [{ id: 'old', versions: [
      { version_id: previous, percentage: 80 }, { version_id: split, percentage: 20 },
    ] }] } });
    if (url.endsWith('/versions/' + split)) return Response.json({ success: true, result: { id: split, resources: { bindings: [editorial] } } });
    return live(url, options);
  };
  await assert.rejects(configure.private(optIn, splitRequest), /disagree/);
  assert.equal((await configure.private(remove, splitRequest)).vars.CMS_MCP_AUTHY_CLIENT_ID, undefined);
  assert.equal((await configure.private({ ...optIn, COMMERCIAL_CMS_MCP_MODE: 'chatgpt' }, splitRequest)).vars.CMS_MCP_AUTHY_CLIENT_ID, chatGptBinding.text);
});

test('only the Backoffice update can stage a dedicated MCP client with live OAuth metadata', async () => {
  const mcpClient = '55555555-5555-4555-8555-555555555556';
  const settings = { ...optIn, CMS_MCP_AUTHY_CLIENT_ID: mcpClient };
  const site = await configure.public(settings, provider());
  assert.equal(site.vars.CMS_MCP_AUTHY_CLIENT_ID, undefined);
  await assert.rejects(configure.private(settings, provider()), /Authy MCP OAuth metadata is unavailable/);
  await assert.rejects(configure.private({ ...settings, CMS_MCP_AUTHY_CLIENT_ID: clientId }, provider({ oauth: true })), /distinct registered Authy client/);
  const backoffice = await configure.private(settings, provider({ oauth: true }));
  assert.equal(backoffice.vars.CMS_MCP_AUTHY_CLIENT_ID, mcpClient);
  const bindings = [...Object.entries(environmentVars(backoffice)).map(([name, text]) => ({ name, type: 'plain_text', text })), editorial, secret];
  assert.doesNotThrow(() => verifyEditorialUpload(backoffice, { resources: { bindings } }));
  assert.throws(() => verifyEditorialUpload(backoffice, { resources: { bindings: bindings.filter(binding => binding.name !== 'CMS_MCP_AUTHY_CLIENT_ID') } }), /Uploaded CMS flags/);
});

test('only Backoffice receives the Argos origin and verifies the uploaded credential binding', async () => {
  const settings = { ...optIn, CMS_TRANSLATION_ORIGIN: translationOrigin };
  const site = await configure.public(settings, provider());
  const backoffice = await configure.private(settings, provider({ translation: true }));
  assert.equal(site.vars.CMS_TRANSLATION_ORIGIN, undefined);
  assert.equal(site.secrets, undefined);
  assert.equal(backoffice.vars.CMS_TRANSLATION_ORIGIN, translationOrigin);
  assert.equal(backoffice.vars.CMS_TRANSLATION_TOKEN, undefined);
  assert.deepEqual(backoffice.secrets.required, ['CMS_CONFIRMATION_KEY', 'CMS_TRANSLATION_TOKEN']);
  const bindings = [...Object.entries(environmentVars(backoffice)).map(([name, text]) => ({ name, type: 'plain_text', text })), editorial, secret];
  assert.doesNotThrow(() => verifyEditorialUpload(backoffice, { resources: { bindings: [...bindings, translationSecret] } }));
  assert.throws(() => verifyEditorialUpload(backoffice, { resources: { bindings } }), /CMS_TRANSLATION_TOKEN secret binding/);
  assert.throws(() => verifyEditorialUpload(backoffice, { resources: { bindings: [...bindings, { ...translationSecret, type: 'plain_text' }] } }), /CMS_TRANSLATION_TOKEN secret binding/);
  await assert.rejects(configure.private(settings, provider()), /already have the CMS_TRANSLATION_TOKEN secret binding/);
  await assert.rejects(configure.private({ ...settings, CMS_TRANSLATION_ORIGIN: 'http://translation.example.test' }, provider()), /must be an HTTPS origin/);
  await assert.rejects(configure.private({ ...settings, CMS_AUTHORING_ENABLED: 'false' }, provider()), /requires CMS authoring/);
});

test('editorial media is staged on the public Worker before Backoffice enables uploads', async () => {
  const settings = { ...optIn, EDITORIAL_CMS_MEDIA_BUCKET: 'mrsoftware-editorial-media' };
  const expected = { binding: 'EDITORIAL_CMS_MEDIA', bucket_name: settings.EDITORIAL_CMS_MEDIA_BUCKET };
  const liveMedia = { name: expected.binding, type: 'r2_bucket', bucket_name: expected.bucket_name };
  assert.deepEqual((await configure.public(settings, provider())).r2_buckets, [expected]);
  await assert.rejects(configure.private(settings, provider()), /Release the public editorial media route/);
  const served = [editorial, liveMedia, { name: 'CMS_PUBLIC_ENABLED', type: 'plain_text', text: 'true' }];
  assert.deepEqual((await configure.private(settings, provider({ peer: served }))).r2_buckets, [expected]);
  await assert.rejects(configure.public({ ...settings, EDITORIAL_CMS_MEDIA_BUCKET: 'mrsoftware-youtube-media' }, provider()), /dedicated/);
  await assert.rejects(configure.public(optIn, provider({ peer: [editorial, liveMedia] })), /keep the approved editorial media bucket/);
});

test('only Backoffice receives the Filey connection, complete and with its key already in place', async () => {
  const connection = { CMS_FILEY_MACHINE_CLIENT_ID: 'mc_backoffice_pictures', CMS_FILEY_AUDIENCE: '77777777-7777-4777-8777-777777777777', CMS_FILEY_CONNECTION_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' };
  const settings = { ...optIn, EDITORIAL_CMS_MEDIA_BUCKET: 'mrsoftware-editorial-media', ...connection };
  Object.defineProperty(settings, 'CMS_FILEY_PRIVATE_JWK', { get() { assert.fail('The release checks that the key is there, never its value'); } });
  const liveMedia = { name: 'EDITORIAL_CMS_MEDIA', type: 'r2_bucket', bucket_name: settings.EDITORIAL_CMS_MEDIA_BUCKET };
  const peer = [editorial, liveMedia, { name: 'CMS_PUBLIC_ENABLED', type: 'plain_text', text: 'true' }];
  assert.ok(!Object.keys((await configure.public(settings, provider({ peer }))).vars).some(name => name.startsWith('CMS_FILEY')));
  const backoffice = await configure.private(settings, provider({ peer, pictures: true }));
  for (const [name, value] of Object.entries(connection)) assert.equal(backoffice.vars[name], value);
  assert.equal(backoffice.vars.CMS_FILEY_PRIVATE_JWK, undefined);
  assert.deepEqual(backoffice.secrets.required, ['CMS_CONFIRMATION_KEY', 'CMS_FILEY_PRIVATE_JWK']);
  const bindings = [...Object.entries(environmentVars(backoffice)).map(([name, text]) => ({ name, type: 'plain_text', text })), editorial, liveMedia, secret];
  assert.doesNotThrow(() => verifyEditorialUpload(backoffice, { resources: { bindings: [...bindings, picturesSecret] } }));
  assert.throws(() => verifyEditorialUpload(backoffice, { resources: { bindings } }), /CMS_FILEY_PRIVATE_JWK secret binding/);
  await assert.rejects(configure.private(settings, provider({ peer })), /already have the CMS_FILEY_PRIVATE_JWK secret binding/);
  for (const name of Object.keys(connection)) {
    for (const value of ['', 'not-an-id']) {
      const partial = { ...optIn, EDITORIAL_CMS_MEDIA_BUCKET: settings.EDITORIAL_CMS_MEDIA_BUCKET, ...connection, [name]: value };
      await assert.rejects(configure.private(partial, provider({ peer, pictures: true })), /must all name the approved Filey connection/);
    }
  }
  await assert.rejects(configure.private({ ...optIn, ...connection }, provider({ pictures: true })), /require CMS authoring and the editorial media bucket/);
});

test('CMS release preflight requires a dedicated migrated D1 and rejects conflicting serving bindings', async () => {
  for (const load of Object.values(configure)) {
    await assert.rejects(load({ ...optIn, EDITORIAL_CMS_D1_DATABASE_ID: '' }, provider()), /valid dedicated/);
    for (const peer of [[], [{ ...editorial, id: salesId }], [{ ...editorial, type: 'plain_text' }], [editorial, editorial]]) {
      await assert.rejects(load(optIn, provider({ peer })), /same EDITORIAL_CMS database/);
    }
  }
  await assert.rejects(configure.private(optIn, provider({ database: { uuid: editorialId, name: 'mrsoftware-sales' } })), /dedicated mrsoftware-editorial/);
  await assert.rejects(configure.private(optIn, provider({ database: { uuid: salesId, name: 'mrsoftware-editorial' } })), /dedicated mrsoftware-editorial/);
  await assert.rejects(configure.private(optIn, provider({ migrated: false })), /CMS migration/);
  await assert.rejects(configure.private({ ...optIn, EDITORIAL_CMS_D1_DATABASE_ID: salesId }, provider()), /separate release-owned/);
  await assert.rejects(configure.public({ ...optIn, CMS_PUBLIC_ENABLED: 'TRUE' }, provider()), /must be true or false/);
  const staged = { ...env, EDITORIAL_CMS_D1_DATABASE_ID: editorialId };
  const commercial = await configure.private(staged, provider({ peer: [] }));
  assert.ok(commercial.d1_databases.some(binding => binding.database_id === editorialId));
  await assert.rejects(configure.public(staged, provider({ peer: [] })), /same EDITORIAL_CMS database/);
  for (const load of Object.values(configure)) {
    await assert.rejects(load(staged, provider({ peer: [{ ...editorial, id: salesId }] })), /same EDITORIAL_CMS database/);
  }
});

test('the website stages the approved binding with credentials limited to Worker metadata', async () => {
  const request = provider();
  const worker = `/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/mrsoftware-commercial`;
  const reads = [];
  const staged = { ...env, EDITORIAL_CMS_D1_DATABASE_ID: editorialId };
  const config = await configure.public(staged, async (url, options) => {
    const endpoint = new URL(url).pathname;
    if (!endpoint.startsWith(`${worker}/`)) {
      return Response.json({ success: false, errors: [{ code: 10000 }] }, { status: 401 });
    }
    reads.push(endpoint);
    return request(url, options);
  });
  assert.deepEqual(reads, [`${worker}/deployments`, `${worker}/versions/${previous}`]);
  assert.equal(config.vars.CMS_PUBLIC_ENABLED, 'false');
  assert.deepEqual(config.d1_databases.find(database => database.binding === 'EDITORIAL_CMS'), {
    binding: 'EDITORIAL_CMS', database_id: editorialId, database_name: 'mrsoftware-editorial',
    migrations_dir: path.join(root, 'cms/migrations'),
  });
});

test('CMS preflight identifies the denied Cloudflare read without logging provider text', async () => {
  const request = provider();
  const reads = [
    [configure.private, `/d1/database/${editorialId}`, 'D1 database metadata'],
    [configure.private, `/d1/database/${editorialId}/query`, 'D1 schema'],
    [configure.public, '/workers/scripts/mrsoftware-commercial/deployments', 'mrsoftware-commercial deployments'],
    [configure.public, `/workers/scripts/mrsoftware-commercial/versions/${previous}`, 'mrsoftware-commercial deployed version'],
  ];
  for (const [load, endpoint, check] of reads) {
    await assert.rejects(load(optIn, async (url, options) => {
      if (!new URL(url).pathname.endsWith(endpoint)) return request(url, options);
      return Response.json({ success: false, errors: [{ code: 10000, message: 'synthetic private provider detail' }] }, { status: 401 });
    }), { message: `Editorial ${check} check failed (HTTP 401, Cloudflare code 10000)` });
  }
  await assert.rejects(configure.public(optIn, async () => new Response('synthetic private error page', { status: 401 })), {
    message: 'Editorial mrsoftware-commercial deployments check failed (HTTP 401)',
  });
});

test('every commercial version with traffic must use the approved binding before the website is staged', async () => {
  const request = provider();
  await assert.rejects(configure.public({ ...optIn, CMS_PUBLIC_ENABLED: 'false' }, (url, options) => {
    if (url.endsWith('/deployments')) return Response.json({ success: true, result: { deployments: [{ versions: [
      { version_id: previous, percentage: 90 }, { version_id: next, percentage: 10 },
    ] }] } });
    if (url.endsWith(`/versions/${next}`)) return Response.json({ success: true, result: { id: next, resources: { bindings: [] } } });
    return request(url, options);
  }), /same EDITORIAL_CMS database/);
});

test('backoffice requires separately named subjects and references an existing secret by name', async () => {
  await assert.rejects(configure.private({ ...optIn, CMS_BACKOFFICE_ENABLED: 'false' }, provider()), /write switches require/);
  await assert.rejects(configure.private({ ...optIn, CMS_EDITOR_SUBJECTS: '' }, provider()), /requires CMS_EDITOR_SUBJECTS/);
  await assert.rejects(configure.private({ ...optIn, CMS_PUBLISHER_SUBJECTS: '' }, provider()), /requires CMS_PUBLISHER_SUBJECTS/);
  for (const signingSecret of [null, { ...secret, type: 'plain_text' }]) {
    await assert.rejects(configure.private(optIn, provider({ signingSecret })), /already have the CMS_CONFIRMATION_KEY secret binding/);
  }
  const settings = Object.defineProperty({ ...optIn, CMS_PUBLISH_ENABLED: 'false' }, 'CMS_CONFIRMATION_KEY', {
    get() { assert.fail('The release must never read the secret value'); },
  });
  const config = await configure.private(settings, provider({ peer: [] }));
  assert.equal(config.vars.CMS_EDITOR_SUBJECTS, editorSubject);
  assert.equal(config.vars.CMS_PUBLISHER_SUBJECTS, publisherSubject);
  assert.deepEqual(config.secrets, { required: ['CMS_CONFIRMATION_KEY'] });
  assert.equal(config.vars.CMS_CONFIRMATION_KEY, undefined);
  assert.equal((await configure.public(optIn, provider())).secrets, undefined);
});

test('initial install keeps its old path and active CMS uses a staged commercial version', async () => {
  const request = provider();
  const initial = (url, options) => url.endsWith('/mrsoftware-commercial/settings')
    ? Response.json({ success: false, errors: [{ code: 10007 }] }, { status: 404 }) : request(url, options);
  const staged = await commercialPreflight({ ...env, COMMERCIAL_RELEASE_MODE: 'initial' }, { request: initial });
  assert.equal(staged.config.vars.CMS_BACKOFFICE_ENABLED, 'false');
  await assert.rejects(commercialPreflight({ ...optIn, COMMERCIAL_RELEASE_MODE: 'initial' }, { request: initial }), /versioned update/);
});

test('CMS staging preserves other commercial bindings including the sales voice ledger', async () => {
  const config = {
    name: 'mrsoftware-commercial', d1_databases: [{ binding: 'DB', database_id: salesId }],
    durable_objects: { bindings: [{ name: 'SALES_VOICE_BUDGET', class_name: 'SalesVoiceBudget', script_name: 'mrsoftware-sales-voice-ledger' }] },
    vars: { SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_MONTHLY_USD: '50' },
  };
  const before = structuredClone(config);
  await configureEditorialRelease(config, optIn, { request: provider(), currentBindings: [secret] });
  assert.deepEqual(config.durable_objects, before.durable_objects);
  assert.deepEqual(config.d1_databases.slice(0, 1), before.d1_databases);
  for (const [name, value] of Object.entries(before.vars)) assert.equal(config.vars[name], value);
});

async function releaseFixture(t, which, patchVersion) {
  const dir = await mkdtemp(path.join(tmpdir(), 'editorial-release-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const writes = [];
  let uploaded;
  const isPublic = which === 'public';
  const worker = isPublic ? 'mrsoftware' : 'mrsoftware-commercial';
  let deployed = false;
  const deps = {
    authorize: async () => ({ pullRequest: 123 }),
    preflight: settings => isPublic ? configure.public(settings, provider()) : commercialPreflight(settings, { request: provider({ translation: true }) }),
    readDeployments: async () => deployed ? [{ id: 'new', versions: [{ version_id: next, percentage: 100 }] }] : deployments,
    run: async args => {
      writes.push(args);
      if (args[1] === 'upload') {
        const config = args[args.indexOf('--config') + 1];
        uploaded = JSON.parse(await readFile(config, 'utf8'));
        return [{ type: 'version-upload', worker_name: worker, version_id: next }];
      }
      deployed = true;
      return [{ type: 'version-deploy', worker_name: worker, deployment_id: 'new' }];
    },
    waitForVersion: async id => {
      assert.equal(id, next);
      const bindings = Object.entries(uploaded.vars).map(([name, text]) => ({ name, text, type: 'plain_text' }));
      bindings.push(...uploaded.d1_databases.map(item => ({ name: item.binding, id: item.database_id, type: 'd1' })));
      if (!isPublic) bindings.push(secret);
      if (uploaded.vars.CMS_TRANSLATION_ORIGIN) bindings.push(translationSecret);
      return { id, resources: { bindings: patchVersion(bindings) } };
    },
    deployVersion: async id => { deployed = true; writes.push(['promote', id]); return { id: 'new' }; },
    readiness: async () => [], sleep: async () => {}, smoke: async () => [], warmHeroCache: async () => [],
    receiptPath: path.join(dir, 'receipt.json'), configPath: path.join(dir, 'commercial.json'),
  };
  return { writes, uploaded: () => uploaded, run: settings => (isPublic ? deployProduction : deployCommercial)({ ...settings, RUNNER_TEMP: dir }, deps) };
}

test('both release paths stop before changing traffic if the staged version loses its input', async t => {
  for (const which of Object.keys(configure)) {
    for (const patch of [
      records => records.filter(binding => binding.name !== 'EDITORIAL_CMS'),
      records => records.map(binding => binding.name === 'EDITORIAL_CMS' ? { ...binding, id: salesId } : binding),
      records => records.map(binding => binding.name === (which === 'public' ? 'CMS_PUBLIC_ENABLED' : 'CMS_PUBLISHER_SUBJECTS') ? { ...binding, text: 'wrong' } : binding),
      records => which === 'public' ? [...records, secret] : records.filter(binding => binding.name !== secret.name),
    ]) {
      const fixture = await releaseFixture(t, which, patch);
      await assert.rejects(fixture.run(optIn), /Uploaded/);
      assert.equal(fixture.writes.length, 1);
      assert.equal(fixture.writes[0][1], 'upload');
    }
    const off = await releaseFixture(t, which, records => records.map(binding => binding.name === (which === 'public' ? 'CMS_PUBLIC_ENABLED' : 'CMS_BACKOFFICE_ENABLED') ? { ...binding, text: 'true' } : binding));
    await assert.rejects(off.run(env), /Uploaded CMS flags/);
    assert.equal(off.writes.length, 1);
  }
});

async function isolatedWorkerSources(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'editorial-wrangler-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'site');
  const inputs = path.join(dir, 'inputs');
  await Promise.all([mkdir(path.join(project, '.local'), { recursive: true }), mkdir(path.join(project, '.commercial-dist'), { recursive: true }), mkdir(inputs)]);
  await Promise.all([
    ...['package.json', '.assetsignore', 'worker.mjs', 'app-version.mjs', 'app-versions.mjs', 'security-headers.mjs', 'elevenlabs-webhook.mjs', 'website-entry.mjs', 'dashboard', 'js/linking.js',
      'cms', 'commercial/server', 'commercial/shared', 'commercial/worker.mjs', 'vendor/boney/cms-v1', 'vendor/argos-translation/v1',
      'tools/prepare-dashboard.mjs', 'tools/dashboard-snapshot.mjs', 'migrations/elevenlabs', 'mobility',
    ].map(source => cp(path.join(root, source), path.join(project, source), { recursive: true })),
    symlink(path.join(root, 'node_modules'), path.join(project, 'node_modules')),
    writeFile(path.join(project, 'index.html'), '<h1>Synthetic company</h1>'),
    writeFile(path.join(project, '.commercial-dist/index.html'), '<h1>Synthetic backoffice</h1>'),
    writeFile(path.join(project, '.local/commercial-asset-policy.json'), '{"protectedAssets":[]}'),
    writeFile(path.join(inputs, 'data.json'), '{"snapshotAt":"2026-12-01","projects":[{"completed":0,"remaining":0}],"portfolio":{"completed":0,"remaining":0}}'),
    writeFile(path.join(inputs, 'graphs.json'), '{"repositories":[{}]}'),
  ]);
  return { dir, project, inputs };
}

test('pinned Wrangler dry-runs the two release bundles with the accepted CMS settings', { timeout: 45000 }, async t => {
  const { dir, project, inputs } = await isolatedWorkerSources(t);
  for (const which of Object.keys(configure)) {
    const fixture = await releaseFixture(t, which, records => records);
    assert.equal((await fixture.run({ ...optIn, CMS_TRANSLATION_ORIGIN: translationOrigin })).state, 'verified');
    assert.ok(!fixture.writes[0].includes('--secrets-file'));
    const config = fixture.uploaded();
    const relocate = original => path.join(project, path.relative(root, original));
    config.main = relocate(config.main);
    config.assets.directory = relocate(config.assets.directory);
    if (config.build) config.build.cwd = relocate(config.build.cwd);
    for (const database of config.d1_databases) database.migrations_dir = relocate(database.migrations_dir);
    const configPath = path.join(dir, `${which}.json`);
    await writeFile(configPath, JSON.stringify(config));
    const args = [...fixture.writes[0]];
    args[args.indexOf('--config') + 1] = configPath;
    args.push('--dry-run', '--outdir', path.join(dir, `${which}-bundle`));
    const output = execFileSync(process.execPath, [path.join(root, 'node_modules/wrangler/bin/wrangler.js'), ...args], {
      cwd: project, encoding: 'utf8', timeout: 15000, env: {
        PATH: process.env.PATH, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, WRANGLER_SEND_METRICS: 'false',
        DASHBOARD_SNAPSHOT_DIR: inputs, NO_COLOR: '1',
      },
    });
    assert.match(output, /dry.run/i);
    assert.match(output, /env\.EDITORIAL_CMS/);
    assert.match(output, /mrsoftware-editorial/);
    if (which === 'public') {
      assert.match(output, /env\.ELEVENLABS_INBOX/);
      assert.match(output, /env\.CMS_PUBLIC_ENABLED/);
      assert.doesNotMatch(output, /CMS_(AUTHORING|PUBLISHER|BACKOFFICE|CONFIRMATION)/);
      assert.doesNotMatch(output, /CMS_TRANSLATION/);
    } else {
      assert.match(output, /env\.DB/);
      assert.match(output, /env\.CMS_EDITOR_SUBJECTS/);
      assert.match(output, /env\.CMS_PUBLISHER_SUBJECTS/);
      assert.match(output, /env\.CMS_TRANSLATION_ORIGIN/);
      assert.doesNotMatch(output, /CMS_PUBLIC_ENABLED/);
    }
  }
});

// Preserve the two independently reviewed release additions together.
test('CMS and Authy coexist without copying either private key into Worker vars', async () => {
  const { authyCustomerFixture } = await import('./helpers/authy-customer.mjs');
  const fixture = authyCustomerFixture();
  const settings = { ...optIn, ...fixture.settings };
  Object.defineProperty(settings, 'CMS_CONFIRMATION_KEY', { get() { assert.fail('Use the existing protected CMS binding, never its value'); } });
  const config = await configure.private(settings, provider());
  assert.deepEqual(config.d1_databases.map(binding => binding.binding), ['DB', 'EDITORIAL_CMS']);
  assert.equal(config.vars.CMS_AUTHORING_ENABLED, 'true');
  assert.equal(config.vars.CMS_PUBLISHER_SUBJECTS, publisherSubject);
  assert.equal(config.vars.AUTHY_FEATURE_CLIENT_ID, fixture.settings.AUTHY_FEATURE_CLIENT_ID);
  assert.equal(config.vars.AUTHY_FEATURE_CONNECTION_ID, fixture.settings.AUTHY_FEATURE_CONNECTION_ID);
  assert.equal(config.vars.AUTHY_FEATURE_PRIVATE_JWK, undefined);
  assert.equal(config.vars.CMS_CONFIRMATION_KEY, undefined);
  assert.deepEqual(config.secrets.required, ['CMS_CONFIRMATION_KEY']);
  assert.equal(fixture.state.exchanges, 0);
});

test('the private queue cannot get traffic without its Entra binding and D1 ledger', async () => {
  const values = { ...optIn, CMS_ARGOS_QUEUE_ENABLED: 'true', CMS_ARGOS_CLIENT_ID: '22222222-3333-4444-5555-666666666666' };
  const secret = { name: 'CMS_ARGOS_CLIENT_SECRET', type: 'secret_text' };
  const request = ({ ledger = true, credential = true, schedule = true } = {}) => async (url, opts) => {
    if (url.endsWith('/query') && JSON.parse(opts.body).sql.includes('editorial_translation_jobs_v1')) {
      const tables = ['editorial_translation_jobs_v1', 'editorial_translation_languages_v1', 'editorial_locale_drafts_v1'];
      return Response.json({ success: true, result: [{ success: true, results: ledger ? tables.map(name => ({ name })) : [] }] });
    }
    if (url.endsWith('/workers/scripts/mrsoftware-commercial/schedules')) return Response.json({
      success: true, result: { schedules: schedule ? [{ cron: '* * * * *' }] : [] },
    });
    const result = await provider()(url, opts);
    if (!url.endsWith('/workers/scripts/mrsoftware-commercial/settings') || !credential) return result;
    const body = await result.json();
    body.result.bindings.push(secret);
    return Response.json(body);
  };
  await assert.rejects(configure.private(values, request({ credential: false })), /CMS_ARGOS_CLIENT_SECRET secret binding/);
  await assert.rejects(configure.private(values, request({ ledger: false })), /Argos CMS migration/);
  await assert.rejects(configure.private(values, request({ schedule: false })), /minute schedule/);
  const privateConfig = await configure.private(values, request());
  assert.equal(privateConfig.vars.CMS_ARGOS_QUEUE_ENABLED, 'true');
  assert.equal(privateConfig.vars.CMS_ARGOS_CLIENT_ID, values.CMS_ARGOS_CLIENT_ID);
  assert.ok(privateConfig.secrets.required.includes(secret.name));
  const publicConfig = await configure.public(values, request());
  assert.ok(!Object.keys(publicConfig.vars).some(name => name.startsWith('CMS_ARGOS_')));
});
