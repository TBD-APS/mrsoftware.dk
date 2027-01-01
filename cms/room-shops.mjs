import { danishTwice, hasEnglish, herNordic, siteKey, validRoomLabel, validRoomLabels } from './room-browser/room-contract.js';
import { roomShopInstallation } from './shop-installations.mjs';

// Every shop the shop editor may serve, one entry each. A running editor serves exactly one of them: its installation
// setting picks the entry, and the other settings must repeat the entry's values. Adding a shop is one entry here and
// no code. The values repeat the shop's own file in TBD-APS/platformy (services/cms/src/Shared/shops).
// The browser gets `page` and the installation's public address, nothing else of an entry.
export const websiteCmsClient = '26b7b4ea-66c9-4bd4-9c8d-54c93a12f0be';
export const theRoom = Object.freeze({
  cmsOrigin: 'https://cms.hernordic.com',
  // Earlier addresses that still answer, for old bookmarks and older storefront bundles.
  formerCmsHost: 'cms.theroom.mrsoftware.dk',
  formerOrigins: ['https://theroom.mrsoftware.dk'],
  client: 'cc51da09-446d-462a-9c52-5f4d23bd2752',
  organization: '1f6cd8b0-dff1-4f38-94b0-073cc61c93eb',
  installation: '0cf85498-bd8b-5a2e-8d7a-41f971d13909',
  installationKey: 'shoppy/the-room-prod',
  shopClient: '07f7a70a-bb65-47a9-9bb1-267d20a82461',
  owner: '98a546a2-9df6-4dc9-8099-43c68de799e3',
  catalogueVersion: 'dff828e197c75e55bfe0280a8f771ae709afad1cc8ea84fe6bc81cd043a27c63',
  page: herNordic,
});

const roles = { installation: 'own', client: 'own', organization: 'shared', shopClient: 'shared', owner: 'shared' };
const canonicalId = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value ?? '') && !/^[0-]+$/.test(value);
const httpsOrigin = value => { try { return new URL(value).origin === value && value.startsWith('https://'); } catch { return false; } };
const names = copy => validRoomLabel(copy?.da) && validRoomLabel(copy.en);

// Shops may share an organization, an owner and a storefront client. What decides whose drafts open is never shared.
export function reviewedShops(shops) {
  const role = new Map([[websiteCmsClient, 'website']]), addresses = new Set(['https://cms.mrsoftware.dk', 'https://mrsoftware.dk']);
  const sites = new Set(), deployments = new Set();
  for (const shop of shops) {
    const refuse = problem => { throw new Error('Reviewed shop ' + shop.page?.site + ': ' + problem + '.'); };
    const { site, brand, origin, document, text, labels, groups, danishOnly, realPage } = shop.page ?? {};
    if (!siteKey(site) || sites.has(site)) refuse('its key must be its own');
    sites.add(site);
    // App names have a shorter bound than the catalogue/site key. Only the explicit
    // reviewed quote entry may supply a separate deployment key; it cannot alias a shop.
    const deployment = shop.quoteOnly === true ? shop.deploymentKey : site;
    if (shop.quoteOnly === true ? typeof deployment !== 'string' || !/^[a-z][a-z0-9-]{0,10}[a-z0-9]$/.test(deployment) :
        Object.hasOwn(shop,'deploymentKey')) refuse('its deployment key must be reviewed and canonical');
    if (deployments.has(deployment)) refuse('its private deployment key must be its own');
    deployments.add(deployment);
    for (const [name, kind] of Object.entries(roles)) {
      const id = shop[name];
      if (name === 'shopClient' && shop.quoteOnly === true && id === null && Object.hasOwn(shop,name)) continue;
      if (!canonicalId(id) || role.has(id) && (kind === 'own' || role.get(id) !== name))
        refuse(name + ' must be a canonical identifier that no other role or shop uses');
      role.set(id, name);
    }
    for (const address of [shop.cmsOrigin, origin, ...(shop.formerOrigins ?? []), ...(shop.formerCmsHost ? ['https://' + shop.formerCmsHost] : [])]) {
      if (!httpsOrigin(address) || addresses.has(address)) refuse('its addresses must be exact https origins of its own');
      addresses.add(address);
    }
    if (shop.quoteOnly === true) {
      if (shop.shopClient !== null || !danishOnly || groups !== undefined || labels !== undefined ||
          shop.formerOrigins !== undefined || shop.formerCmsHost !== undefined ||
          site !== 'mr-software-quote' || document !== 'page-mr-software-quote' ||
          origin !== 'https://shop.mrsoftware.dk' || typeof brand !== 'string' || !brand.trim() ||
          shop.catalogueVersion !== 'd819e2b61e96fd467efccf015d4fe74f1123303a78616f98ea80f51ebf6861e4' ||
          !text || Object.keys(text).length !== 2 || text.heading !== 'cms_7q2w9tmk' || text.listLabel !== 'cms_8s3h6nvp')
        refuse('quote-only shops require the exact Danish text-only contract and no storefront client');
      continue;
    }
    const page = danishOnly ? danishTwice(shop.page) : shop.page;
    if (typeof brand !== 'string' || !brand.trim() || !siteKey(document) || !/^[a-f0-9]{64}$/.test(shop.catalogueVersion) ||
        !text?.headline || !text.lead || Object.values(text).some(id => !/^cms_[2-9a-hjkmnp-tv-z]{8}$/.test(id)))
      refuse('its name, page and text fields are required');
    if (danishOnly && hasEnglish(shop.page) || labels !== undefined && !validRoomLabels(page.labels) ||
        groups && (!Object.keys(groups).length || !Object.keys(groups).every(siteKey) || !Object.values(page.groups).every(names)))
      refuse('its captions and product groups must have a text in each of its languages');
    // Groups are ordered beside the captions, so they need the page that holds both.
    if (groups && !labels || realPage !== undefined && realPage !== false) refuse('its captions and its own page are set or left out');
  }
  return Object.freeze([...shops]);
}

export const roomShops = reviewedShops([theRoom]);

// Wrong settings never pick another shop. They leave HER NORDIC, whose own values then refuse them.
export const roomShopFor = (settings, shops = roomShops) =>
  shops.find(shop => shop.installation === settings.PLATFORM_CMS_INSTALLATION_ID) ?? theRoom;

// index.html is HER NORDIC's page. Another shop gets the same page with its own name and description in it.
// The selected shop's installation address goes on the body so the backoffice link can follow that shop.
export function roomShopPage(html, shop) {
  const { page } = shop;
  const safe = text => text.replace(/[&<>"]/g, sign => '&#' + sign.charCodeAt(0) + ';');
  let next = html;
  if (page !== herNordic) {
    const start = `<body data-site="${herNordic.site}">`;
    if (html.split(start).length !== 2) throw new Error('The shop editor page does not name its shop.');
    next = html.replaceAll(herNordic.brand, () => safe(page.brand)).replace(start, () =>
      `<body data-site="${page.site}"${page.danishOnly ? ' data-danish-only' : ''} data-room-shop="${safe(JSON.stringify(page))}">`);
  }
  const installation = roomShopInstallation(shop);
  if (!installation || !next.includes('<body')) return next;
  return next.replace('<body', () => `<body data-room-installation="${safe(JSON.stringify(installation))}"`);
}
