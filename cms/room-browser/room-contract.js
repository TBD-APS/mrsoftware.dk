// The rules for The Room's content modules. The editor checks a draft with them before it saves, and the
// origin checks every draft and every published layout with them. They mirror room-modules-v5 in
// TBD-APS/platformy (services/cms/contracts/room-modules-v5.json); the shop has its own reader.
export const roomBlockLimit = 16;
export const siteBlockLimit = 48;
// Unsaved drafts may only cross to the canonical shop preview, never a configurable public origin.
export const roomDraftPreviewOrigin = 'https://hernordic.com';
export const roomDraftPreviewAllowed = origin => origin === roomDraftPreviewOrigin;
export const roomDraftFrameSource = origin => roomDraftPreviewAllowed(origin) ? roomDraftPreviewOrigin : "'none'";
export const roomDraftPreviewPeer = (event, frameWindow) => Boolean(frameWindow) && roomDraftPreviewAllowed(event?.origin) && event.source === frameWindow;
export const pageTypes = ['home', 'product', 'products', 'universe', 'article', 'club', 'tour', 'about', 'newsletter'];
export const siteKey = key => typeof key === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(key);
export const pictureId = image => image?.assetId ?? image?.preset;
export const roomIcons = Object.freeze(['guarantee', 'shipping', 'returns', 'support', 'payment', 'donation']);

const exact = (value, keys) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) &&
  value !== '00000000-0000-0000-0000-000000000000';
const plain = (text, max, lines = false) => typeof text === 'string' && text.trim().length > 0 && text.length <= max &&
  !(lines ? /[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/u : /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u).test(text);
const many = (list, min, max, check) => Array.isArray(list) && list.length >= min && list.length <= max && list.every(check);
const both = (value, check) => check(value.da) && check(value.en);

// Only captions are editable. A caption is rendered as text, never used as a URL.
// Link destinations and legal captions stay in the shop. Both languages are required.
export const roomLabelKeys = Object.freeze(['menuProducts', 'menuUniverse', 'footerProducts', 'footerArticles', 'footerContact']);
export const validRoomLabel = text => plain(text, 32) && text === text.trim() && /[\p{L}\p{Nd}]/u.test(text) && !/\p{Cf}/u.test(text);
export const validRoomLabels = labels => exact(labels, ['da', 'en']) && both(labels, copy =>
  exact(copy, roomLabelKeys) && roomLabelKeys.every(key => validRoomLabel(copy[key])));

export const isRoomAsset = id => typeof id === 'string' && /^ast_[a-f0-9]{64}$/.test(id);
export const isRoomImage = image => (exact(image, ['assetId', 'alt']) && isRoomAsset(image.assetId) ||
  exact(image, ['preset', 'alt']) && siteKey(image.preset)) &&
  exact(image.alt, ['da', 'en']) && both(image.alt, text => plain(text, 240));

const story = copy => exact(copy, ['heading', 'body']) && plain(copy.heading, 100) && plain(copy.body, 500, true);
const list = copy => exact(copy, ['items']) && many(copy.items, 1, 6, item =>
  exact(item, ['heading', 'text']) && plain(item.heading, 80) && plain(item.text, 280));
const button = copy => exact(copy, ['heading', 'label']) && plain(copy.heading, 80) && plain(copy.label, 80);
// The section kinds may leave the body empty, never the heading.
const section = max => copy => exact(copy, ['heading', 'body']) && plain(copy.heading, 100) &&
  (copy.body === '' || plain(copy.body, max, true));
const link = value => exact(value, ['target', 'da', 'en']) && ['product', 'collection'].includes(value.target) &&
  both(value, text => plain(text, 80));
const row = value => exact(value, ['da', 'en']) && both(value, pair =>
  exact(pair, ['ours', 'theirs']) && plain(pair.ours, 100) && plain(pair.theirs, 100));
const utc = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|\+00:00)$/.test(value) && !Number.isNaN(Date.parse(value));

// version is the first room-modules version that knows the kind. Fields not named here are refused, not ignored.
const kinds = {
  story: { version: 1, copy: story },
  faq: { version: 1, copy: story },
  callout: { version: 1, copy: story },
  benefits: { version: 1, copy: list },
  steps: { version: 1, copy: list },
  cta: { version: 1, copy: button },
  imageText: { version: 2, copy: story, required: { images: value => many(value, 1, 1, isRoomImage) } },
  gallery: { version: 2, copy: story, required: { images: value => many(value, 2, 6, isRoomImage) &&
    new Set(value.map(pictureId)).size === value.length } },
  announcement: { version: 3, copy: section(500), optional: { endsAt: utc, action: link } },
  hero: { version: 3, copy: section(500), required: { images: value => many(value, 1, 1, isRoomImage) },
    optional: { videoAssetId: isRoomAsset, action: link } },
  trust: { version: 3, copy: section(500), required: { items: value => many(value, 2, 4, item =>
    exact(item, ['da', 'en', 'icon']) && roomIcons.includes(item.icon) && both(item, section(160))) } },
  comparison: { version: 3, copy: section(500), required: { columns: row, rows: value => many(value, 2, 8, row) } },
  pictureGrid: { version: 5, copy: copy => exact(copy, ['heading', 'body']) &&
    (copy.heading === '' || plain(copy.heading, 100)) && (copy.body === '' || plain(copy.body, 500, true)),
    required: { items: value => many(value, 0, 12, item =>
      exact(item, ['da', 'en', 'image']) && isRoomImage(item.image) && both(item, section(240))) } },
  included: { version: 3, copy: section(500), required: { items: value => many(value, 2, 12, item =>
    exact(item, ['da', 'en', 'image']) && isRoomImage(item.image) && both(item, section(240))) } },
};

export function validRoomBlock(block) {
  const rule = block && typeof block.kind === 'string' && Object.hasOwn(kinds, block.kind) ? kinds[block.kind] : null;
  if (!rule) return false;
  const required = Object.entries(rule.required ?? {});
  const optional = Object.entries({ ...rule.optional,
    // The campaign bar is on every page, so it never names one.
    ...(block.kind === 'announcement' ? {} : { page: value => pageTypes.includes(value) }),
    ...(['story', 'pictureGrid'].includes(block.kind) ? { slot: siteKey } : {}),
  }).filter(([key]) => Object.hasOwn(block, key));
  return exact(block, ['id', 'kind', 'da', 'en', ...[...required, ...optional].map(([key]) => key)]) && uuid(block.id) &&
    both(block, rule.copy) && [...required, ...optional].every(([key, check]) => check(block[key])) &&
    block.da.items?.length === block.en.items?.length;
}

export function validRoomBlocks(blocks) {
  if (!many(blocks, 0, siteBlockLimit, validRoomBlock)) return false;
  const slots = blocks.filter(b => b.slot).map(b => (b.page ?? 'home') + '/' + b.slot);
  return new Set(slots).size === slots.length &&
    blocks.filter(block => block.kind === 'announcement').length <= 1 &&
    new Set(blocks.map(block => block.id)).size === blocks.length;
}

/** The oldest version a reader must know to show these blocks. */
export function roomModulesVersion(blocks) {
  if (blocks.length > roomBlockLimit || blocks.some(b => b.slot || b.kind === 'pictureGrid' ||
      (b.page && !['home', 'product'].includes(b.page)) ||
      b.images?.some(image => image.preset) || b.items?.some(item => item.image?.preset))) return 5;
  if (blocks.length > 8 || blocks.some(block => Object.hasOwn(block, 'page'))) return 3;
  return Math.max(1, ...blocks.map(block => kinds[block.kind].version));
}

// A template describes existing components. Neither editors nor the public descriptor
// choose code, CSS, origins or asset paths. The installation selects the site.
const components = ['hero', 'offer', 'grid', 'latest', 'catalogue', 'product', 'articles', 'article',
  'scenes', 'membership', 'intro', 'seller', 'signup', 'modules'];
export function validSiteProfile(profile, site) {
  const {version, brand, featuredSku, pages, presets, defaults, theme, locales} = profile ?? {};
  if (version !== 1 || profile.site !== site || !plain(brand, 60) || !plain(featuredSku, 64) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(featuredSku) ||
      !many(locales, 1, 2, code => code === 'da' || code === 'en') ||
      !exact(theme, ['ink', 'muted', 'edge', 'action', 'mint', 'surface']) ||
      !Object.values(theme).every(value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) ||
      !presets || typeof presets !== 'object' || Array.isArray(presets) ||
      !many(Object.keys(presets), 0, 64, siteKey) ||
      (profile.heroImage !== undefined && !Object.hasOwn(presets, profile.heroImage)) ||
      (profile.productVideos !== undefined && !many(profile.productVideos, 0, 12, video =>
        exact(video, ['preset', 'da', 'en']) && siteKey(video.preset) && Object.hasOwn(presets, video.preset) &&
        both(video, title => plain(title, 160)))) ||
      !many(pages, 1, pageTypes.length, page => pageTypes.includes(page?.id) && plain(page.title, 60) &&
        many(page.sections, 1, components.length, name => components.includes(name)) &&
        page.sections.at(-1) === 'modules' && new Set(page.sections).size === page.sections.length &&
        (!page.locales || many(page.locales, 1, 2, lang => locales.includes(lang)))) ||
      new Set(pages.map(page => page.id)).size !== pages.length || !validRoomBlocks(defaults)) return false;
  return defaults.every(block => block.slot && pages.some(page => page.id === block.page) &&
    (!block.items || block.items.every(item => Object.hasOwn(presets, item.image.preset))));
}

// Validate references against the installed profile, never a site or URL submitted in the draft.
export function validSiteBlocks(profile, blocks) {
  return validRoomBlocks(blocks) && blocks.every(block => {
    const page = block.page ?? 'home';
    if (block.kind !== 'announcement' && !profile.pages.some(p => p.id === page)) return false;
    if (block.slot && !profile.defaults.some(d => d.page === page && d.slot === block.slot && d.kind === block.kind)) return false;
    const valid = image => !image?.preset || Object.hasOwn(profile.presets, image.preset);
    return (block.images ?? []).every(valid) && (block.items ?? []).every(item => valid(item.image));
  });
}
