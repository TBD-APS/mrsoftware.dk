import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { buildAzureHomeCatalogue } from '../../tools/platform-azure-home-catalogue.mjs';
import { packageAzurePublic } from '../../tools/package-azure-public.mjs';
import { createAzurePublicOrigin } from '../../tools/azure-public-origin.mjs';
import { PublicHomeUnavailable } from '../../tools/azure-home-publication.mjs';
import { corporatePreviewCatalogue } from '../../cms/corporate-home-preview.mjs';
import { packageAzurePlatformCms } from '../../tools/package-azure-platform-cms.mjs';
import { fakeAuthy, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';
const editor = origin + '/backoffice/cms/platform/';
const cookie = { name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: origin, secure: true, httpOnly: true };

async function routeOnlyToLocalOrigin(context, port, publicPort, traffic = []) {
  await context.route('**/*', async route => {
    const browserRequest = route.request();
    const url = new URL(browserRequest.url());
    const targetPort = url.origin === origin ? port : url.origin === 'https://mrsoftware.dk' ? publicPort : undefined;
    traffic.push({url:browserRequest.url(),method:browserRequest.method(),body:browserRequest.postData(),privateCookie:(await browserRequest.allHeaders()).cookie?.includes('__Host-mr-platform-cms=')===true});
    if (!targetPort) return route.abort();
    const response = await route.fetch({
      url: 'http://127.0.0.1:' + targetPort + url.pathname + url.search,
      headers: { ...await browserRequest.allHeaders(), host: url.host },
      maxRedirects: 0,
    });
    try {
      // Preserve the API response rather than dropping repeated response fields.
      // Raw Authy redirects and separate cookies are also verified in the Node origin test.
      await route.fulfill({ response });
    } finally { await response.dispose(); }
  });
}

test('the Azure-only browser bundle saves and reopens a private bilingual draft', async ({ context, page, browser }) => {
  const temp = await mkdtemp(join(tmpdir(), 'platform-cms-ux-'));
  const root = join(temp, 'bundle');
  const platform = platformFixture();
  let server, fresh;
  try {
    await packageAzurePlatformCms('.commercial-dist', root);
    server = await createAzurePlatformCmsOrigin(root, { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
      { authy: fakeAuthy, fetcher: platform.fetcher, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await routeOnlyToLocalOrigin(context, server.address().port);
    await context.addCookies([cookie]);
    await page.goto(editor);
    const danish = page.getByRole('group', { name: 'Dansk' }).getByLabel('Overskrift');
    const english = page.getByRole('group', { name: 'English' }).getByLabel('Overskrift');
    await danish.fill('Kun dansk kladde');
    await english.fill('Private English draft');
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    await expect(page.getByRole('button', { name: /udgiv|publish/i })).toHaveCount(0);
    fresh = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
    await routeOnlyToLocalOrigin(fresh, server.address().port);
    await fresh.addCookies([cookie]);
    const reopened = await fresh.newPage();
    await reopened.goto(editor);
    await expect(reopened.getByRole('group', { name: 'Dansk' }).getByLabel('Overskrift')).toHaveValue('Kun dansk kladde');
    await expect(reopened.getByRole('group', { name: 'English' }).getByLabel('Overskrift')).toHaveValue('Private English draft');
    expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(1);
    expect(platform.calls.some(call => call.operation === 'publish')).toBe(false);
  } finally {
    try { await fresh?.close(); }
    finally {
      try {
        if (server) await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      } finally { await rm(temp, { recursive: true, force: true }); }
    }
  }
});

test('the modular homepage catalogue opens the six private sections and saves the selected field', async ({ context, page }) => {
  const temp = await mkdtemp(join(tmpdir(), 'platform-cms-modules-'));
  const root = join(temp, 'bundle');
  const source = JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  const specs = buildAzureHomeCatalogue(source).documents['home-page'].fields;
  const platform = platformFixture(specs);
  const suggestions = [];
  const spec = specs.find(field => field.label === 'Kundecase · Efter · tekst');
  const price = specs.find(field => field.label === 'Priser · Beskrivelse');
  let server;
  try {
    await packageAzurePlatformCms('.commercial-dist', root);
    server = await createAzurePlatformCmsOrigin(root, { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
      { authy: fakeAuthy, fetcher: platform.fetcher, suggest: async input => {
        suggestions.push(input);
        return {changes: [{id: spec.id, text: 'Ny privat tekst til kundecasen.'}]};
      }, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await routeOnlyToLocalOrigin(context, server.address().port);
    await context.addCookies([cookie]);
    await page.goto(editor);
    await page.getByRole('button', { name: 'Redigér i preview' }).click();
    await expect(page.getByRole('heading', { name: 'Forsidens sektioner' })).toBeVisible();
    await expect(page.locator('.cms-home-module h3')).toHaveText(['Intro', 'Produkter', 'Kundecase', 'Demo', 'Priser', 'Kontakt']);
    const viewport = page.locator('#cms-layout-frame');
    const actual = page.frameLocator('#cms-layout-frame');
    await expect(viewport).toHaveAttribute('sandbox', 'allow-same-origin');
    await expect(actual.locator('section[data-home-module]')).toHaveCount(6);
    await expect(actual.locator('[data-cms-id]')).toHaveCount(specs.length);
    await expect(actual.locator('script, a[href], form')).toHaveCount(0);
    await expect(actual.locator('#contact')).toBeVisible();
    await expect(actual.locator('#hero h1')).toBeVisible();
    await page.getByLabel('Bredde').selectOption('mobile');
    await expect(viewport).toHaveAttribute('data-width', 'mobile');
    await expect(viewport).toBeVisible();
    expect(await viewport.evaluate(frame => frame.getBoundingClientRect().width)).toBeLessThanOrEqual(390);
    await actual.getByRole('button', { name: /Priser · Beskrivelse:/ }).click();
    const direct = page.locator('#cms-layout-field').getByLabel(price.label, {exact: true});
    await direct.fill('<b>Privat dansk tekst</b>');
    await expect(actual.locator('[data-cms-id="' + price.id + '"]')).toHaveText('<b>Privat dansk tekst</b>');
    await expect(actual.locator('[data-cms-id="' + price.id + '"] b')).toHaveCount(0);
    await page.getByLabel('Sprog', {exact: true}).selectOption('en');
    await expect(actual.locator('html')).toHaveAttribute('lang', 'en');
    await expect(actual.locator('[data-cms-id="' + price.id + '"]')).toHaveText(price.defaults.en.text);
    await page.getByLabel('Sprog', {exact: true}).selectOption('da');
    await expect(actual.locator('[data-cms-id="' + price.id + '"]')).toHaveText('<b>Privat dansk tekst</b>');
    await page.getByRole('button', {name: 'Skjul sitets layout'}).click();
    await page.getByLabel('Sektion', {exact: true}).selectOption('proof');
    await page.getByLabel('Hvad skal ændres?').fill('Gør kundecasen mere konkret.');
    await page.getByRole('button', {name: 'Vis forslag i preview'}).click();
    await expect(page.locator('#cms-suggestion-status')).toHaveText('Forslaget vises i preview. Det er ikke gemt.');
    await expect(page.getByRole('button', {name: /Kundecase · Efter · tekst: Ny privat tekst/})).toBeVisible();
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({locale: 'da', module: 'proof', description: 'Gør kundecasen mere konkret.'});
    expect(suggestions[0].fields).toHaveLength(6);
    expect(platform.calls.some(call => call.operation === 'draft')).toBe(false);
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.locator('#cms-status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    const saved = platform.calls.find(call => call.operation === 'draft');
    expect(saved.input.content.da.fields[spec.id].text).toBe('Ny privat tekst til kundecasen.');
    expect(saved.input.content.en.fields[spec.id]).toEqual(spec.defaults.en);
    expect(saved.input.content.da.fields[price.id].text).toBe('<b>Privat dansk tekst</b>');
    expect(saved.input.content.en.fields[price.id]).toEqual(price.defaults.en);
    await page.reload();
    await expect(page.getByRole('group', {name: 'Dansk'}).getByLabel(price.label, {exact: true})).toHaveValue('<b>Privat dansk tekst</b>');
    await expect(page.getByRole('group', {name: 'Dansk'}).getByLabel(spec.label, {exact: true})).toHaveValue('Ny privat tekst til kundecasen.');
    await page.getByRole('button', {name: 'Redigér i preview'}).click();
    const alternateDraft = structuredClone(saved.input.content);
    alternateDraft.da.fields[spec.id].text = 'Gemt af samme CMS fra en anden klient.';
    platform.replaceDraft(alternateDraft, '55555555-5555-4555-8555-555555555502');
    await expect(page.getByRole('button', {name: /Kundecase · Efter · tekst: Gemt af samme CMS/})).toBeVisible({timeout: 10000});
    await expect(viewport).toBeVisible();
    await expect(actual.locator('[data-cms-id="' + spec.id + '"]')).toHaveText('Gemt af samme CMS fra en anden klient.');
    await page.route('**/api/cms/platform/draft', route =>
      route.fulfill({ status: 401, json: { error: { code: 'sign_in_required' } } }));
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.locator('#cms-error')).toHaveText('Din session til Platform CMS er udløbet.');
    await expect(viewport).toBeHidden();
    await expect(viewport).not.toHaveAttribute('srcdoc', /.+/);
    await expect(actual.locator('[data-cms-id]')).toHaveCount(0);
    expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(1);
    expect(platform.calls.some(call => call.operation === 'publish')).toBe(false);
  } finally {
    try {
      if (server) await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    } finally { await rm(temp, { recursive: true, force: true }); }
  }
});

test('owner publishes the exact bilingual preview, including an unsaved change, and verifies public receipt', async ({ context, page }) => {
  const temp = await mkdtemp(join(tmpdir(), 'platform-cms-publish-'));
  const root = join(temp, 'bundle');
  const source = JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
  const specs = buildAzureHomeCatalogue(source).documents['home-page'].fields;
  const platform = platformFixture(specs, {canPublish: true});
  const verified = [];
  let server;
  try {
    await packageAzurePlatformCms('.commercial-dist', root);
    server = await createAzurePlatformCmsOrigin(root, { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
      { authy: fakeAuthy, fetcher: platform.fetcher, verifyPublication: async revision => {
        verified.push(revision);
        return true;
      }, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await routeOnlyToLocalOrigin(context, server.address().port);
    await context.addCookies([cookie]);
    await page.goto(editor);
    await page.getByRole('button', { name: 'Redigér i preview' }).click();
    await page.getByRole('button', {name: /^Intro · Overskrift:/}).click();
    await page.locator('#cms-visual-field').getByRole('textbox').fill('Forside klar til udgivelse');
    await expect(page.getByText('Den offentlige side ændres først, når du udgiver.')).toBeVisible();
    await expect(page.getByText('Udgiv den viste kladde på mrsoftware.dk på begge sprog.')).toBeVisible();
    await expect(page.getByText('Alle redigerbare tekstfelter udgives på én gang', {exact:false})).toBeVisible();
    await expect(page.getByRole('link',{name:'den danske forside'})).toHaveAttribute('href','https://mrsoftware.dk/da/');
    await expect(page.getByRole('link',{name:'den engelske forside'})).toHaveAttribute('href','https://mrsoftware.dk/');
    const publish = page.getByRole('button', {name: 'Udgiv nu'});
    page.once('dialog', async dialog => {
      expect(dialog.message()).toContain('alle viste tekstfelter');
      expect(dialog.message()).toContain('sammenlignet begge sprog');
      await dialog.dismiss();
    });
    await publish.click();
    expect(platform.calls.some(call => call.operation === 'draft')).toBe(false);
    page.once('dialog', dialog => dialog.accept());
    await publish.click();
    await expect(page.locator('#cms-publish-status')).toHaveText('Udgivet og verificeret på mrsoftware.dk på begge sprog.');
    const draft = platform.calls.find(call => call.operation === 'draft');
    const request = platform.calls.find(call => call.operation === 'publish-preview');
    const field = specs.find(field => field.label === 'Intro · Overskrift');
    expect(draft.input.content.da.fields[field.id].text).toBe('Forside klar til udgivelse');
    expect(draft.input.content.en.fields[field.id]).toEqual(field.defaults.en);
    expect(request.input).toMatchObject({confirmed: true, revision: verified[0], expectedVersion: verified[0]});
    expect(platform.calls.filter(call => call.operation === 'publish-preview')).toHaveLength(1);
  } finally {
    try {
      if (server) await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    } finally { await rm(temp, { recursive: true, force: true }); }
  }
});

test('an administrator edits the actual inert storefront in both languages and revokes a dirty frame on expiry', async ({ context, page }) => {
  const temp=await mkdtemp(join(tmpdir(),'corporate-real-preview-'));
  const root=join(temp,'browser'), web=join(temp,'public');
  const scope={organizationId:'6d8403bf-21cb-41bd-aa31-e92a9a035235',applicationId:'website',installationId:'4b8cf329-ed78-4bbc-93ef-c678899f85a6'};
  const source=JSON.parse(await readFile(new URL('../../tools/azure-homepage-content.json',import.meta.url),'utf8'));
  const specs=buildAzureHomeCatalogue(source).documents['home-page'].fields;
  const platform=platformFixture(specs,{scope,catalogue:corporatePreviewCatalogue,canPublish:true});
  const corporateClient='26b7b4ea-66c9-4bd4-9c8d-54c93a12f0be';
  const settingsForOwner={...settings,PLATFORM_CMS_AUTHY_CLIENT_ID:corporateClient,PLATFORM_CMS_ORGANIZATION_ID:scope.organizationId,PLATFORM_CMS_INSTALLATION_ID:scope.installationId,
    PLATFORM_CMS_CATALOGUE_VERSION:corporatePreviewCatalogue,PLATFORM_CMS_PRIVATE_BACKEND:privateBackend,MR_CMS_BROWSER_PUBLISH:'true'};
  let assignment, active=true;
  const administrator={...fakeAuthy,active:async()=>active,validate:async(token,config)=>token==='cms-fixture-token'&&config.clientId===corporateClient?
    {sub:'66666666-6666-4666-8666-666666666602',authy_roles:[{org:scope.organizationId,role:'admin'}],
      ...(assignment===undefined?{}:{authy_corporate_cms_access:assignment})}:null};
  const traffic=[];let editorServer,publicServer,sourceMode='bundled';
  try{
    await packageAzurePlatformCms('.commercial-dist',root);await packageAzurePublic(web,undefined,{profile:'minimum'});
    editorServer=await createAzurePlatformCmsOrigin(root,settingsForOwner,{authy:administrator,fetcher:platform.fetcher,
      backendFingerprint:createHash('sha256').update(privateBackend).digest('hex')});
    publicServer=createAzurePublicOrigin(web,{profile:'minimum',indexPublic:true,homepage:async()=>{
      if(sourceMode==='unavailable')throw new PublicHomeUnavailable();
      if(sourceMode==='bundled')return null;
      return {snapshot:source,source:sourceMode,revision:'12345678-4321-4678-8765-123456789012'};
    }});
    for(const s of [editorServer,publicServer]){s.listen(0,'127.0.0.1');await once(s,'listening');}
    await routeOnlyToLocalOrigin(context,editorServer.address().port,publicServer.address().port,traffic);
    await context.addCookies([cookie]);
    // A legitimately signed ordinary/admin/bootstrapped role is not enough without explicit assignment proof.
    await page.goto(origin+'/health');
    for (assignment of [undefined,'legacy-admin',['managed-explicit-admin-v1']]){
      expect(await page.evaluate(async path=> (await fetch(path,{headers:{Accept:'application/json'},redirect:'manual'})).status,editor)).toBe(401);
      expect(await page.evaluate(async()=> (await fetch('/api/cms/platform/open',{method:'POST',headers:{'X-Requested-With':'MRSoftware','Content-Type':'application/json'},body:'{}'})).status)).toBe(401);
    }
    expect(platform.calls).toHaveLength(0);
    expect(traffic.some(row=>row.url.startsWith('https://mrsoftware.dk/'))).toBe(false);
    assignment='managed-explicit-admin-v1';await page.goto(editor);
    const frame=page.locator('#cms-layout-frame'), actual=page.frameLocator('#cms-layout-frame');
    await expect(frame).toHaveAttribute('src',/^https:\/\/mrsoftware\.dk\/cms-preview\/da\/#/);
    await expect(actual.locator('html')).toHaveAttribute('lang','da');
    await expect(actual.locator('#hero')).toBeVisible();
    await expect(page.locator('#cms-layout-status')).toHaveText('Grundlag: indbyggede tekster. Der er ingen publiceret CMS-version.');
    await expect(page.locator('#cms-layout-selection')).toBeHidden();
    await expect(page.getByRole('button',{name:'Luk felt'})).toBeHidden();
    await expect(actual.locator('script')).toHaveCount(1);
    await expect(actual.locator('a[href],form,#consent')).toHaveCount(0);
    const spec=specs.find(f=>f.label==='Priser · Beskrivelse');
    const target=actual.locator(`[data-cms-id="${spec.id}"]`);
    await expect(target).toHaveText(spec.defaults.da.text);
    await target.click();
    await expect(page.locator('#cms-layout-selection')).toBeVisible();
    await page.getByRole('button',{name:'Luk felt'}).click();
    await expect(page.locator('#cms-layout-selection')).toBeHidden();
    await target.click();const input=page.locator('#cms-layout-field').getByLabel(spec.label,{exact:true});
    await input.fill('<b>Privat dansk prøve</b>');await expect(target).toHaveText('<b>Privat dansk prøve</b>');
    await expect(target.locator('b')).toHaveCount(0);
    // Message from the correct parent origin but a foreign nonce/snapshot must not render.
    await page.evaluate(({id, values})=>{
      const f=document.getElementById('cms-layout-frame');f.contentWindow.postMessage({type:'mr-preview-draft',protocol:1,
        nonce:'11111111-1111-4111-8111-111111111111',locale:'da',version:null,sequence:9999,
        catalogueVersion:'1f230df2060865730dbde713a8176cc767e398c6b107e86c99ca7f6ca27b9f4b',fields:{...values,[id]:'Foreign override'},selected:null},'https://mrsoftware.dk');
    },{id:spec.id,values:Object.fromEntries(specs.map(f=>[f.id,f.defaults.da.text]))});
    await expect(target).toHaveText('<b>Privat dansk prøve</b>');
    sourceMode='stale';
    await page.getByLabel('Sprog',{exact:true}).selectOption('en');
    await expect(actual.locator('html')).toHaveAttribute('lang','en');
    await expect(target).toHaveText(spec.defaults.en.text);
    await expect(page.locator('#cms-layout-status')).toHaveText('Grundlag: sidst bekræftede CMS-version. Den nyeste version kan ikke bekræftes lige nu.');
    sourceMode='published';
    await page.getByLabel('Sprog',{exact:true}).selectOption('da');await expect(target).toHaveText('<b>Privat dansk prøve</b>');
    await expect(page.locator('#cms-layout-status')).toHaveText('Grundlag: publiceret CMS-version. Dine ændringer er kun kladde.');
    sourceMode='unavailable';
    await page.getByLabel('Sprog',{exact:true}).selectOption('en');
    await expect(page.locator('#cms-layout-status')).toHaveText('Grundlag: indbyggede tekster. CMS svarer ikke lige nu.');
    await page.getByLabel('Sprog',{exact:true}).selectOption('da');await expect(target).toHaveText('<b>Privat dansk prøve</b>');
    await page.getByLabel('Bredde').selectOption('mobile');
    expect(await frame.evaluate(f=>f.getBoundingClientRect().width)).toBeGreaterThanOrEqual(388);
    expect(await frame.evaluate(f=>f.getBoundingClientRect().width)).toBeLessThanOrEqual(390);
    expect(traffic.filter(row=>row.url.startsWith('https://mrsoftware.dk/')).every(row=>row.method==='GET' && row.body===null && !row.privateCookie && !row.url.includes('Privat'))).toBe(true);
    expect(traffic.some(row=>!row.url.startsWith('https://mrsoftware.dk/')&&!row.url.startsWith(origin+'/'))).toBe(false);
    expect(platform.calls.some(call=>['draft','publish-preview'].includes(call.operation))).toBe(false);
    // Saving a synthetic draft updates the version of the active frame without a reload.
    await page.getByRole('button',{name:'Gem og se kladde'}).click();
    await expect(page.locator('#cms-status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    await target.click();await page.locator('#cms-layout-field').getByLabel(spec.label,{exact:true}).fill('Ny ugemt tekst i preview');
    await expect(target).toHaveText('Ny ugemt tekst i preview');
    expect(platform.calls.filter(call=>call.operation==='draft')).toHaveLength(1);
    expect(platform.calls.some(call=>call.operation==='publish-preview')).toBe(false);
    // Even a dirty unsaved preview must close promptly when the session is revoked.
    active=false; // Actual current Authy access probe now denies the still-signed token.
    await expect(page.locator('#cms-error')).toHaveText('Din session til Platform CMS er udløbet.',{timeout:10000});
    await expect(frame).toBeHidden();await expect(frame).not.toHaveAttribute('src',/.+/);await expect(frame).not.toHaveAttribute('srcdoc',/.+/);
  }finally{
    for(const s of [editorServer,publicServer])if(s)await new Promise(resolve=>{s.close(resolve);s.closeAllConnections();});
    await rm(temp,{recursive:true,force:true});
  }
});
