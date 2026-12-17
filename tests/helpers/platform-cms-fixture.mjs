export const target = Object.freeze({ organizationId: '22222222-2222-4222-8222-222222222201', applicationId: 'website',
  installationId: '33333333-3333-4333-8333-333333333301' });
export const otherInstallation = '33333333-3333-4333-8333-333333333302';
export const catalogueVersion = 'a'.repeat(64);
export const context = { ...target, catalogueVersion };
export const field = 'cms_23456789';
export const fixtureRevision = '55555555-5555-4555-8555-555555555501';
export const authyClientId = '11111111-1111-4111-8111-111111111101';
export const settings = { PLATFORM_CMS_ENABLED: 'true', PLATFORM_CMS_AUTHY_CLIENT_ID: authyClientId,
  PLATFORM_CMS_ORGANIZATION_ID: target.organizationId, PLATFORM_CMS_INSTALLATION_ID: target.installationId,
  PLATFORM_CMS_CATALOGUE_VERSION: catalogueVersion };

export function platformFixture(specs) {
  const calls = [];
  let draft;
  let revision = null;
  let site = target;
  let status = 200;
  return { calls, replaceDraft(content, version) { draft = content; revision = version; }, switch(target) { site = target; }, status(value) { status = value; }, fetcher: async (url, request) => {
    const operation = url.pathname.split('/').at(-1);
    const input = JSON.parse(request.body);
    calls.push({ operation, input, url: url.href, redirect: request.redirect, authorization: request.headers.Authorization });
    if (status !== 200) return Response.json({ error: { code: 'forbidden' } }, { status });
    if (operation === 'sites') return Response.json({ sites: [{ target: site, domains: ['mrsoftware.dk'], catalogueVersion, permissions: ['read', 'edit'] }] });
    if (operation === 'read') return Response.json({ fields: specs ?? [{ id: field, kind: 'plain', label: 'Overskrift', maxLength: 100,
      defaults: { da: { text: 'Den offentlige overskrift' }, en: { text: 'Public heading' } } }],
      catalogueVersion, version: revision, publishedRevision: null, draft: draft ? { content: draft } : null });
    if (operation === 'draft') {
      draft = input.content;
      revision = fixtureRevision;
      return Response.json({ revision, version: revision, publishedRevision: null });
    }
    if (operation === 'preview') return Response.json({ revision, locales: Object.keys(draft).filter(locale => ['da', 'en'].includes(locale))
      .map(locale => ({ locale, proposed: draft[locale].fields })) });
    return new Response(null, { status: 404 });
  } };
}

export const fixtureOwner = '66666666-6666-4666-8666-666666666601';
export const fakeAuthy = {
  server: 'https://authy.mrsoftware.dk',
  validate: async (token, config) => token === 'cms-fixture-token' && config.clientId === authyClientId ? { sub: fixtureOwner } : null,
  active: async () => true,
};
