import { theRoom } from './room-shops.mjs';

// Private, server-owned article transport. Never enables import, public projection or release.
// This is an opt-in fixture seam; no production environment or page enables it.
const binding = Object.freeze({ site: 'the-room', installationId: theRoom.installation });
export const articleOperations = Object.freeze(['room-articles-list', 'room-articles-read', 'room-articles-preview', 'room-articles-mutate']);
const object = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const exact = (value, names) => object(value) && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const only = (value, names) => object(value) && Object.keys(value).every(name => names.includes(name));
const key = value => typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const language = value => value === 'da' || value === 'en';
const version = value => Number.isSafeInteger(value) && value > 0;
const status = value => ['draft', 'in_review', 'published', 'archived'].includes(value);
const bound = value => exact(value, ['site', 'installationId']) && value.site === binding.site && value.installationId === binding.installationId;
const same = (left,right) => {
  if (Object.is(left,right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item,i)=>same(item,right[i]));
  if (!object(left) || !object(right)) return false;
  const keys=Object.keys(left);
  return keys.length===Object.keys(right).length && keys.every(name=>Object.hasOwn(right,name)&&same(left[name],right[name]));
};
const text = (value, limit = 5000) => typeof value === 'string' && value.length <= limit;
const optional = (value, limit) => value == null || text(value, limit);
const textList = (value, count, limit) => Array.isArray(value) && value.length <= count && value.every(item => text(item, limit));
const rows = value => Array.isArray(value) && value.length <= 50 && value.every(row => textList(row, 5, 500));
const blockFields = ['type','text','ordered','items','assetId','alt','caption','label','href','columns','rows'];
const bodyFields = ['kind','slug','locale','title','intro','heroAssetId','heroAlt','body','topics','relatedProductIds','relatedContentIds','seoTitle','seoDescription','sources'];
const sourceFields = ['title','publisher','url','reviewedOn'];
const block = value => only(value, blockFields) && ['paragraph','heading2','note','list','image','model','cta','facts','table'].includes(value.type)
  && optional(value.text,5000) && (value.ordered == null || typeof value.ordered === 'boolean') && (value.items == null || textList(value.items,50,2000))
  && optional(value.assetId,128) && optional(value.alt,300) && optional(value.caption,500) && optional(value.label,200) && optional(value.href,4096)
  && (value.columns == null || textList(value.columns,5,500)) && (value.rows == null || rows(value.rows));
// Structural projection, not the authority for article validity or asset admission. That remains the CMS service.
// Unknown fields fail closed instead of being silently dropped or leaked into the browser.
function articleBody(value) {
  return only(value, bodyFields) && value.kind === 'article' && key(value.slug) && language(value.locale)
    && text(value.title,200) && text(value.intro,600) && optional(value.heroAssetId,128) && optional(value.heroAlt,300)
    && Array.isArray(value.body) && value.body.length <= 100 && value.body.every(block)
    && textList(value.topics,8,40) && textList(value.relatedProductIds,100,80) && textList(value.relatedContentIds,100,80)
    && optional(value.seoTitle,120) && optional(value.seoDescription,300) && Array.isArray(value.sources) && value.sources.length <= 100
    && value.sources.every(source => only(source, sourceFields) && text(source.title,2000) && text(source.publisher,2000)
      && text(source.url,4096) && optional(source.reviewedOn,10)) && new TextEncoder().encode(JSON.stringify(value)).length <= 65_536;
}
const summary = item => exact(item, ['id','slug','locale','status','version','title']) && key(item.id) && key(item.slug)
  && language(item.locale) && status(item.status) && version(item.version) && text(item.title,200);
const snapshotFields = ['version','input','publishedAt','reviewedAt','reviewedBy','sourceReportedReviewedAt','needsReview'];
const entryFields = ['id','slug','locale','status','version','editToken','draft','published','reviewedAt','reviewedBy','updatedBy','updatedAt','needsReview'];
const snapshot = value => only(value, snapshotFields) && version(value.version) && (value.needsReview === true ? object(value.input) && key(value.input.slug) && language(value.input.locale) : articleBody(value.input)) && text(value.publishedAt,80)
  && optional(value.reviewedAt,80) && optional(value.reviewedBy,200) && optional(value.sourceReportedReviewedAt,80) && typeof value.needsReview === 'boolean';
function entry(value) {
  return only(value, entryFields) && key(value.id) && key(value.slug) && language(value.locale) && status(value.status) && version(value.version)
    && uuid(value.editToken) && articleBody(value.draft) && value.draft.slug === value.slug && value.draft.locale === value.locale
    && (value.published == null || (snapshot(value.published) && value.published.version <= value.version
      && value.published.input.slug === value.slug && value.published.input.locale === value.locale))
    && (value.status !== 'published' || value.published?.version === value.version) && (value.status !== 'archived' || value.published == null)
    && optional(value.reviewedAt,80) && optional(value.reviewedBy,200) && text(value.updatedBy,200) && text(value.updatedAt,80)
    && typeof value.needsReview === 'boolean';
}

// A flagged historical publication can be retained unchanged in the CMS while staff edit a valid new draft.
// Never forward its unvalidated legacy body; the editor only needs the locked address and publication metadata.
function projectEntry(value) {
  return value.published?.needsReview === true ? {...value,published:{...value.published,input:{slug:value.published.input.slug,locale:value.published.input.locale},contentWithheld:true}} : value;
}

export function reviewedArticleShop(shop, config) {
  return shop?.page?.site === binding.site && shop.installation === theRoom.installation && shop.organization === theRoom.organization
    && shop.client === theRoom.client && shop.owner === theRoom.owner && shop.shopClient === theRoom.shopClient
    && shop.cmsOrigin === theRoom.cmsOrigin && shop.catalogueVersion === theRoom.catalogueVersion
    && config?.clientId === theRoom.client && config.target?.organizationId === theRoom.organization && config.target?.applicationId === 'shoppy'
    && config.target?.installationId === binding.installationId && config.catalogueVersion === theRoom.catalogueVersion;
}
// This collection never accepts an arbitrary storefront override as its identity.
const reviewedOrigins = [theRoom.page.origin, ...(theRoom.formerOrigins ?? [])];
export const reviewedArticleOrigin = origin => reviewedOrigins.includes(origin);
const reviewedDomains = reviewedOrigins.map(origin => new URL(origin).host);
export const reviewedArticleDomain = (site, allowedHosts=reviewedDomains) => Array.isArray(site?.domains) && site.domains.some(domain => typeof domain === 'string' && /^[A-Za-z0-9.-]+$/.test(domain) && reviewedDomains.includes(domain.toLowerCase()) && allowedHosts.includes(domain.toLowerCase()));

// Even the configured owner must have a current organization-wide grant. A branch grant, public identity,
// stale/omitted or ambiguous grant never opens this new collection.
export function articleRole(identity, organization) {
  if (!object(identity) || Object.hasOwn(identity,'authy_kind') || !uuid(identity.sub) || !Array.isArray(identity.authy_roles)) return null;
  const grants = identity.authy_roles.filter(grant => object(grant) && grant.org === organization && !Object.hasOwn(grant,'filial'));
  return grants.length === 1 && ['admin','employee'].includes(grants[0].role) ? grants[0].role : null;
}

export function articleInput(operation, body) {
  if (!bound(body?.binding)) return null;
  if (operation === 'room-articles-list') return exact(body, ['binding']) ? { binding } : null;
  if (operation === 'room-articles-read') return exact(body, ['binding','id']) && key(body.id) ? { binding, id:body.id } : null;
  if (operation === 'room-articles-preview') return exact(body, ['binding','id','editToken','version']) && key(body.id)
    && uuid(body.editToken) && version(body.version) ? { binding, id:body.id, editToken:body.editToken, version:body.version } : null;
  if (operation !== 'room-articles-mutate' || !exact(body,['binding','mutation'])) return null;
  const mutation = body.mutation;
  if (!object(mutation) || !['create','edit','review'].includes(mutation.action) || !uuid(mutation.key) || !key(mutation.id)
    || (mutation.action === 'create' ? mutation.expectedToken !== null : !uuid(mutation.expectedToken))) return null;
  const writeDraft = mutation.action !== 'review';
  if (!exact(mutation, ['key','action','id','expectedToken', ...(writeDraft ? ['input'] : [])]) || (writeDraft && !articleBody(mutation.input))) return null;
  // The receiving CMS maps these explicit allowed strings to its server enum. Never forward a raw numeric enum.
  return { binding, mutation:{key:mutation.key, action:mutation.action, id:mutation.id, expectedToken:mutation.expectedToken,
    ...(writeDraft && {input:mutation.input})} };
}
export function articleScope(role, permissions) {
  const read = ['admin','employee'].includes(role) && Array.isArray(permissions) && permissions.includes('read');
  const edit = read && permissions.includes('edit');
  return { read, edit, review:edit && role === 'admin', publish:false, archive:false };
}
export const mayCallArticle = (input, scope) => scope.read && (!input.mutation || (input.mutation.action === 'review' ? scope.review : scope.edit));
export function articleOutput(operation, response, input, scope) {
  if (!bound(response?.binding)) return null;
  if (operation === 'room-articles-list') {
    if (!exact(response,['binding','scope','items']) || !exact(response.scope,['read','edit','review','publish','archive'])
      || !Object.values(response.scope).every(value => typeof value === 'boolean') || response.scope.read !== true
      || response.scope.publish || response.scope.archive || !Array.isArray(response.items) || response.items.length > 2000
      || !response.items.every(summary) || new Set(response.items.map(item => item.id)).size !== response.items.length) return null;
    const edit = scope.edit && response.scope.edit;
    return { binding, scope:{read:true,edit,review:edit && scope.review && response.scope.review,publish:false,archive:false}, items:response.items };
  }
  if (operation === 'room-articles-read') return exact(response,['binding','entry']) && entry(response.entry) && response.entry.id === input.id
    ? {binding, entry:projectEntry(response.entry)} : null;
  if (operation === 'room-articles-preview') return exact(response,['binding','id','editToken','version','draft']) && response.id === input.id
    && response.editToken === input.editToken && response.version === input.version && articleBody(response.draft)
    ? {binding,id:response.id,editToken:response.editToken,version:response.version,draft:response.draft} : null;
  if (operation === 'room-articles-mutate') {
    const mutation = input.mutation;
    return exact(response,['binding','mutationKey','entry']) && response.mutationKey === mutation.key && entry(response.entry)
      && response.entry.id === mutation.id && response.entry.editToken !== mutation.expectedToken
      && response.entry.status === (mutation.action === 'review' ? 'in_review' : 'draft')
      && (mutation.action === 'review' || same(response.entry.draft,mutation.input))
      && (mutation.action !== 'create' || (response.entry.version === 1 && response.entry.published == null))
      ? {binding,mutationKey:response.mutationKey,entry:projectEntry(response.entry)} : null;
  }
  return null;
}
