import { createHash, randomUUID } from 'node:crypto';
import { reviewedShops, theRoom } from '../../cms/room-shops.mjs';

// A made-up second shop: only Danish, with product groups, and without anything that is the blender's.
// Its installation and page are the ones in TBD-APS/platformy services/cms/contracts/room-modules-v6.json.
export const secondShop = Object.freeze({
  cmsOrigin: 'https://cms.second-shop.test',
  client: '44444444-4444-4444-8444-444444444402',
  organization: theRoom.organization,
  installation: '44444444-4444-4444-8444-444444444401',
  installationRecord: Object.freeze({ hosting: Object.freeze({ origin: 'https://second-shop.test' }) }),
  shopClient: '44444444-4444-4444-8444-444444444403',
  owner: theRoom.owner,
  catalogueVersion: 'c'.repeat(64),
  page: {
    site: 'second-shop', brand: 'Anden Butik', origin: 'https://second-shop.test', document: 'page-second-home',
    text: { headline: 'cms_3c4d5e6f', lead: 'cms_7g8h9j2k' }, danishOnly: true,
    labels: { da: { menuProducts: 'Varer', menuUniverse: 'Guides', footerProducts: 'Alle varer', footerArticles: 'Læs mere', footerContact: 'Skriv til os' } },
    groups: { grooming: { da: 'Grooming' }, hair: { da: 'Hår' }, wellness: { da: 'Wellness' } },
  },
});
// A made-up shop with one page, a fixed menu and footer, and packages with no price. Its own page cannot show a draft.
export const packageShop = Object.freeze({
  cmsOrigin: 'https://cms.package-shop.test',
  client: '66666666-6666-4666-8666-666666666602',
  organization: '66666666-6666-4666-8666-666666666604',
  installation: '66666666-6666-4666-8666-666666666601',
  shopClient: theRoom.shopClient,
  owner: theRoom.owner,
  catalogueVersion: 'd'.repeat(64),
  page: {
    site: 'package-shop', brand: 'Pakkebutik', origin: 'https://package-shop.test', document: 'page-package-home',
    text: { headline: 'cms_5f6g7h8j', lead: 'cms_9k2m3n4p' }, danishOnly: true, realPage: false,
  },
});
export const shops = reviewedShops([theRoom, secondShop, packageShop]);
export const settingsFor = shop => {
  const backend = 'https://ca-' + shop.page.site + '-cms-prod.internal.fixture1.swedencentral.azurecontainerapps.io';
  return {
    PLATFORM_CMS_ENABLED: 'true', ROOM_CMS_BROWSER: 'true', BACKOFFICE_HOST: new URL(shop.cmsOrigin).host,
    PLATFORM_CMS_AUTHY_CLIENT_ID: shop.client, PLATFORM_CMS_ORGANIZATION_ID: shop.organization,
    PLATFORM_CMS_INSTALLATION_ID: shop.installation, PLATFORM_CMS_CATALOGUE_VERSION: shop.catalogueVersion,
    AUTHY_CLIENT_ID: shop.shopClient, ROOM_CMS_OWNER_OBJECT_ID: shop.owner,
    PLATFORM_CMS_PRIVATE_BACKEND: backend, ROOM_CMS_PRIVATE_BACKEND_SHA256: createHash('sha256').update(backend).digest('hex'),
  };
};
export const ownerAuthy = shop => ({ server: 'https://authy.mrsoftware.dk', active: async () => true,
  validate: async (token, config) => token === 'owner' && config.clientId === shop.client ? { sub: shop.owner } : null });

const profile = {
  version: 1, site: 'second-shop', brand: 'Anden Butik', featuredSku: 'TRIMMER-1', locales: ['da'],
  theme: { ink: '#1b2430', muted: '#4a5563', edge: '#d5dae1', action: '#1f4e79', mint: '#e6edf5', surface: '#f7f9fb' },
  presets: {}, productVideos: [],
  pages: [{ id: 'home', title: 'Forside', sections: ['hero', 'groups', 'modules'] },
    { id: 'product', title: 'Produktside', sections: ['product', 'modules'] }],
  defaults: [],
};
const packageProfile = { ...profile, site: 'package-shop', brand: 'Pakkebutik', featuredSku: 'PACKAGE-1', presets: { team: 'team' },
  pages: [{ id: 'home', title: 'Forside', sections: ['hero', 'packages', 'modules'] }] };
const offer = { sku: 'TRIMMER-1', productId: '11111111-1111-4111-8111-111111111111', version: 1, name: 'Skægtrimmer',
  priceMinor: 39900, available: 3, media: [], sale: null };
const english = value => JSON.stringify(value).includes('"en":');

// Answers as the private CMS and the shop's public API do for the second shop. It keeps to the CMS's own rules:
// no English in, no English out, and the groups in every saved draft.
export function secondCms(shop = secondShop) {
  const calls = [], target = { organizationId: shop.organization, applicationId: 'shoppy', installationId: shop.installation };
  const refused = code => Response.json({ error: { code } }, { status: 400 });
  const groupKeys = shop.page.groups && Object.keys(shop.page.groups);
  const field = (id, label, text) => ({ id, label, kind: 'plain', maxLength: 1200, defaults: { da: { kind: 'plain', text } } });
  const text = { catalogueVersion: shop.catalogueVersion, version: null, draft: null, publishedRevision: null, audit: [],
    fields: [field(shop.page.text.headline, 'Overskrift', 'Klar på fem minutter'), field(shop.page.text.lead, 'Indledning', 'Udstyr til hverdagen.')] };
  const layout = { supportsLabels: true, supportsV5: true, danishOnly: true, ...(groupKeys && { groupKeys }), version: null, draft: null,
    publishedRevision: null, canRollback: false };
  let previous = null, published = null;
  const operations = {
    sites: () => ({ sites: [{ target, domains: [new URL(shop.page.origin).host], catalogueVersion: shop.catalogueVersion,
      permissions: ['read', 'edit', 'publish'] }] }),
    read: () => text,
    draft(input) {
      if (input.content.schemaVersion !== 'v2' || Object.keys(input.content).sort().join() !== 'catalogueVersion,da,schemaVersion') return refused('invalid_content');
      Object.assign(text, { version: randomUUID(), draft: { info: { id: randomUUID() }, content: input.content } });
      return { version: text.version, revision: text.draft.info.id };
    },
    'room-media-list': () => ({ assets: [] }),
    'room-modules-read': input => input.reviewRollback ? { ...layout, previous } : layout,
    'room-modules-draft'(input) {
      const { blocks, labels, groups } = input;
      if (groupKeys ? !Array.isArray(groups) || groups.some(group => !groupKeys.includes(group.key)) : groups) return refused('invalid_request');
      return Object.assign(layout, { version: randomUUID(), draft: { revision: randomUUID(), blocks, ...(groups && { groups }), ...(labels && { labels }) } });
    },
    'room-modules-publish'(input) {
      if (input.revision !== layout.draft.revision) return refused('stale_revision');
      previous = published;
      published = layout.draft;
      return Object.assign(layout, { version: randomUUID(), publishedRevision: input.revision, canRollback: true });
    },
    'room-modules-rollback'() {
      published = previous;
      return Object.assign(layout, { version: randomUUID(), publishedRevision: published?.revision ?? null, canRollback: false });
    },
  };
  const pages = shop === packageShop ? { 'cms/site': packageProfile } : {
    'cms/site': profile, storefront: { site: 'second-shop', currency: 'DKK', catalogue: [offer], payment: 'stripe', paymentMode: 'live',
      product: { sku: offer.sku, language: 'da', description: 'Trimmer til skæg.', specifications: '' } },
    editorial: { items: [] }, banner: {},
  };
  return {
    calls, layout, text, published: () => published,
    async fetcher(url, init) {
      const address = new URL(url), operation = address.pathname.split('/').at(-1);
      if (address.origin === shop.page.origin) {
        calls.push({ shop: address.pathname + address.search });
        // The gateway passes a theme picture on by its type, and the browser draws nothing of this one.
        if (/\/cms\/images\/team$/.test(address.pathname)) return new Response('picture', { headers: { 'content-type': 'image/webp' } });
        const found = pages[address.pathname.replace('/api/shop/' + shop.page.site + '/', '')];
        return found ? Response.json(found) : new Response(null, { status: 404 });
      }
      const input = JSON.parse(init.body);
      calls.push({ operation, input });
      if (english(input)) return refused('invalid_request');
      const answer = Object.hasOwn(operations, operation) ? operations[operation](input) : new Response(null, { status: 404 });
      return answer instanceof Response ? answer : Response.json(answer);
    },
  };
}
