// Worker-compatible editorial operations. The existing product supplies its exact-scope policy,
// fresh authenticated grant and storage with an atomic compare-and-exchange.
export class CmsError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function require(condition, code) {
  if (!condition) throw new CmsError(code);
}

const identifier = value => typeof value === 'string' && value.length <= 80 && value === value.trim() &&
  /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(value);
const idempotencyKey = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{8,100}$/.test(value);
const revisionId = value => typeof value === 'string' && value !== '00000000-0000-0000-0000-000000000000' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const text = (value, limit) => typeof value === 'string' && value.length <= limit && value.trim().length > 0 &&
  !/[<>\p{Cc}]/u.test(value);
const path = value => typeof value === 'string' && value.length <= 200 &&
  /^\/(?:[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*(?:\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)*\/?)?(?:#[a-zA-Z0-9_-]+)?$/.test(value) &&
  !/[\r\n\u2028\u2029]/u.test(value);
const present = (value, key) => Object.hasOwn(value, key);
const shape = (value, required, optional = []) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && required.every(key => present(value, key)) &&
  Object.keys(value).every(key => required.includes(key) || optional.includes(key));
const scoped = (a, b) => a?.product === b.product && a.tenant === b.tenant && a.site === b.site;
const link = value => shape(value, ['label', 'path']) && text(value.label, 80) && path(value.path);
const locales = ['da', 'en'];
const inputs = new Map([
  ['read', ['document']],
  ['preview', ['document', 'revision']],
  ['draft', ['document', 'expectedVersion', 'idempotencyKey', 'content']],
  ['approve', ['document', 'expectedVersion', 'idempotencyKey', 'revision']],
  ['publish', ['document', 'expectedVersion', 'idempotencyKey', 'revision']],
  ['rollback', ['document', 'expectedVersion', 'idempotencyKey', 'revision', 'expectedPublishedRevision', 'reason']],
  ['withdraw', ['document', 'expectedVersion', 'idempotencyKey', 'expectedPublishedRevision', 'reason']],
]);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

const empty = () => ({ version: null, draft: null, approved: null, published: null, revisions: [], audit: [], receipts: [] });
function find(state, id) {
  const found = state.revisions.find(item => item.info.id === id) ?? null;
  require(!found || found.info.schemaVersion === 'v1', 'invalid_content');
  return found;
}
const diff = (before, proposed) => locales.map(locale => ({
  locale, published: before?.[locale] ?? null, proposed: proposed[locale] ?? null,
}));

export function createCms({ store, policy, now = () => new Date().toISOString() }) {
  function checkAddress(document) {
    require(shape(document, ['scope', 'entry']) && shape(document.scope, ['product', 'tenant', 'site']) &&
      [...Object.values(document.scope), document.entry].every(identifier), 'invalid_request');
  }

  function checkEntry(document) {
    const kind = policy.blockKind(document);
    require(['hero', 'story', 'navigation', 'page', 'fields'].includes(kind), 'unknown_entry');
    return kind;
  }

  function validNavigation(document, menu) {
    if (!shape(menu, ['kind', 'version', 'items']) || menu.kind !== 'navigation' || menu.version !== 'v1' ||
      !Array.isArray(menu.items) || menu.items.length < 1 || menu.items.length > 12) return false;
    return menu.items.every(item => shape(item, ['id', 'label', 'destination']) && identifier(item.id) &&
      text(item.label, 80) && identifier(item.destination) && policy.isNavigationDestination?.(document, item.destination) === true) &&
      new Set(menu.items.map(item => item.id)).size === menu.items.length;
  }

  function validEditorialBlock(document, block, kind) {
    const valid = kind === 'hero'
      ? shape(block, ['kind', 'heading', 'emphasis', 'cta']) && text(block.emphasis, 100) && link(block.cta)
      : shape(block, ['kind', 'heading', 'body'], ['link', 'media']) && text(block.body, 1200) &&
        (block.link == null || link(block.link)) &&
        (block.media == null || shape(block.media, ['variant', 'alt']) && identifier(block.media.variant) &&
          text(block.media.alt, 180) && policy.isPublicVariant(document, block.media.variant));
    return valid && block.kind === kind && text(block.heading, 120);
  }

  function validPage(document, locale, page) {
    if (!shape(page, ['kind', 'id', 'path', 'template', 'blocks']) || page.kind !== 'page' || page.id !== document.entry ||
      !path(page.path) || page.path.length < 2 || page.path.includes('#') ||
      policy.isPagePath?.(document, locale, page.path) !== true ||
      !shape(page.template, ['id', 'version']) || page.template.id !== 'hero-story' || page.template.version !== 'v1' ||
      !Array.isArray(page.blocks) || page.blocks.length !== 2) return false;
    const [hero, story] = page.blocks;
    const slot = (item, kind) => shape(item, ['id', 'content']) && identifier(item.id) && validEditorialBlock(document, item.content, kind);
    return slot(hero, 'hero') && slot(story, 'story') && hero.id !== story.id;
  }

  function validFields(block) {
    if (!shape(block, ['kind', 'fields']) || block.kind !== 'fields' ||
      !Array.isArray(block.fields) || block.fields.length > 128) return false;
    return block.fields.every(field => shape(field, ['id', 'text']) && identifier(field.id) && text(field.text, 1200)) &&
      new Set(block.fields.map(field => field.id)).size === block.fields.length;
  }

  function checkContent(document, content, complete) {
    require(shape(content, [], locales) && locales.some(locale => content[locale] != null), 'invalid_content');
    if (complete) require(locales.every(locale => content[locale] != null), 'missing_locale');
    const kind = checkEntry(document);
    for (const locale of locales) {
      const block = content[locale];
      if (block == null) continue;
      if (kind === 'navigation') require(validNavigation(document, block), 'invalid_content');
      else if (kind === 'page') require(validPage(document, locale, block), 'invalid_content');
      else if (kind === 'fields') require(validFields(block), 'invalid_content');
      else require(validEditorialBlock(document, block, kind), 'invalid_content');
    }
    if (kind === 'navigation' && content.da && content.en) {
      const { da, en } = content;
      require(da.items.length === en.items.length && da.items.every((item, index) =>
        item.id === en.items[index].id && item.destination === en.items[index].destination), 'invalid_content');
    }
    if (kind === 'page' && content.da && content.en) {
      const { da, en } = content;
      require(da.template.id === en.template.id && da.template.version === en.template.version &&
        da.blocks.every((block, index) => block.id === en.blocks[index].id), 'invalid_content');
    }
  }

  async function readPublished(document, locale) {
    checkAddress(document);
    checkEntry(document);
    require(locales.includes(locale), 'invalid_locale');
    const state = await store.read(document);
    if (!state?.published) return null;
    const published = find(state, state.published);
    require(published, 'invalid_content');
    checkContent(document, published.content, true);
    return { revision: published.info.id, locale, block: structuredClone(published.content[locale]) };
  }

  async function dispatch(action, args, resolveGrant, confirmed) {
    require(inputs.has(action), 'unknown_operation');
    require(shape(args, inputs.get(action), action === 'draft' ? ['reason'] : []), 'invalid_request');
    const { document } = args;
    const revision = action === 'withdraw' ? args.expectedPublishedRevision : args.revision;
    checkAddress(document);
    const actor = await resolveGrant(document.scope);
    require(typeof actor?.subject === 'string' && actor.subject.trim(), 'sign_in_required');
    const permission = action === 'read' || action === 'preview' ? 'read' : action === 'draft' ? 'edit' : 'publish';
    require(scoped(actor.scope, document.scope) && actor.permissions.includes(permission), 'forbidden');
    checkEntry(document);
    if (action === 'read' || action === 'preview') {
      if (action === 'preview') require(revisionId(revision), 'invalid_request');
      const state = (await store.read(document)) ?? empty();
      if (action === 'read') return structuredClone({
        version: state.version, draft: find(state, state.draft), approvedRevision: state.approved,
        publishedRevision: state.published, audit: state.audit.slice(-50), history: state.revisions.slice(-50).map(item => item.info),
      });
      const proposal = find(state, revision);
      require(proposal, 'revision_not_found');
      checkContent(document, proposal.content, false);
      const current = find(state, state.published);
      const preview = diff(current?.content, proposal.content);
      const parent = find(state, proposal.info.parent);
      require(proposal.info.parent === null || parent, 'invalid_content');
      return structuredClone({ version: state.version, revision, locales: preview,
        missingLocales: preview.filter(item => item.proposed === null).map(item => item.locale),
        info: proposal.info, parentDiff: diff(parent?.content, proposal.content) });
    }

    require(confirmed, 'confirmation_required');
    const { expectedVersion, expectedPublishedRevision = null, idempotencyKey: key, reason = null } = args;
    const guardsPublic = action === 'rollback' || action === 'withdraw';
    require(idempotencyKey(key) && (revisionId(expectedVersion) || action === 'draft' && expectedVersion === null) &&
      (action === 'draft' || revisionId(revision)) && (reason === null || text(reason, 240)) &&
      (!guardsPublic || revisionId(expectedPublishedRevision) && text(reason, 240)), 'invalid_request');
    const feature = action === 'draft' ? 'cms.authoring' : 'cms.publish';
    require(await policy.isEnabled?.(document, feature) === true, 'feature_disabled');
    const content = action === 'draft' && args.content != null
      ? { da: null, en: null, ...args.content }
      : null;
    // Include only normalized business arguments. Trust the host for confirmation and subject identity.
    const payload = new TextEncoder().encode(JSON.stringify(canonical({ action, expectedVersion, revision: revision ?? null, content, reason, expectedPublishedRevision })));
    const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', payload)), byte =>
      byte.toString(16).padStart(2, '0')).join('');

    for (let attempt = 0; attempt < 3; attempt++) {
      const state = (await store.read(document)) ?? empty();
      const existing = state.receipts.find(item => item.actor === actor.subject && item.key === key);
      if (existing) {
        require(existing.fingerprint === fingerprint, 'idempotency_key_reused');
        return structuredClone(existing.result);
      }
      require(state.version === expectedVersion && (!guardsPublic || state.published === expectedPublishedRevision), 'stale_version');
      const at = now();
      const next = transition(document, state, action, revision, args.content, actor.subject, at, reason);
      const result = { version: crypto.randomUUID(), revision: next.revision, publishedRevision: next.state.published };
      if (await store.compareExchange(document, state.version, {
        ...next.state, version: result.version,
        audit: [...state.audit, { action, revision: result.revision, actor: actor.subject, at, reason }],
        receipts: [...state.receipts, { actor: actor.subject, key, fingerprint, result }],
      })) return structuredClone(result);
    }
    throw new CmsError('write_conflict');
  }

  function transition(document, state, action, revision, content, actor, at, reason) {
    if (action === 'draft') {
      checkContent(document, content, false);
      const id = crypto.randomUUID();
      const draft = { info: { id, schemaVersion: "v1", parent: state.draft, actor, at, reason },
        content: structuredClone({ da: null, en: null, ...content }) };
      return { revision: id, state: { ...state, draft: id, revisions: [...state.revisions, draft] } };
    }
    if (action === 'withdraw') return { revision, state: { ...state, published: null, approved: null } };
    const target = find(state, revision);
    require(target, 'revision_not_found');
    require(!state.audit.some(item => item.action === 'withdraw' && item.revision === revision), 'withdrawn_revision');
    checkContent(document, target.content, true);
    if (action === 'rollback') {
      require(state.published !== revision && state.audit.some(item => item.action === 'publish' && item.revision === revision),
        'invalid_transition');
      return { revision, state: { ...state, published: revision, approved: null } };
    }
    if (action === 'approve') {
      require(state.draft === revision, 'stale_revision');
      require(state.approved !== revision, 'invalid_transition');
      return { revision, state: { ...state, approved: revision } };
    }
    require(state.approved === revision || state.draft === revision, 'stale_revision');
    require(state.approved === revision, 'approval_required');
    require(state.published !== revision, 'invalid_transition');
    return { revision, state: { ...state, published: revision, approved: null } };
  }

  return {
    readPublished,
    async readPublic(document, locale) {
      try { return await readPublished(document, locale); }
      catch (error) {
        if (error instanceof CmsError && (error.code === 'store_unavailable' || error.code === 'invalid_content')) return null;
        throw error;
      }
    },
    callApi: (action, args, grant) => dispatch(action, args, grant, true),
    callMcp: (tool, args, grant, confirmed) => {
      require(tool.startsWith('cms_v1_'), 'unknown_operation');
      return dispatch(tool.slice('cms_v1_'.length), args, grant, confirmed === true);
    },
  };
}
