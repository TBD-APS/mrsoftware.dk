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

const identifier = value => typeof value === 'string' && value.length <= 80 && /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(value);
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
  ['rollback', ['document', 'expectedVersion', 'idempotencyKey', 'revision']],
]);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

const empty = () => ({ version: null, draft: null, approved: null, published: null, revisions: [], audit: [], receipts: [] });
const find = (state, id) => state.revisions.find(item => item.id === id) ?? null;

export function createCms({ store, policy, now = () => new Date().toISOString() }) {
  function checkAddress(document) {
    require(shape(document, ['scope', 'entry']) && shape(document.scope, ['product', 'tenant', 'site']) &&
      [...Object.values(document.scope), document.entry].every(identifier), 'invalid_request');
  }

  function checkEntry(document) {
    const kind = policy.blockKind(document);
    require(kind === 'hero' || kind === 'story', 'unknown_entry');
    return kind;
  }

  function checkContent(document, content, complete) {
    require(shape(content, [], locales) && locales.some(locale => content[locale] != null), 'invalid_content');
    if (complete) require(locales.every(locale => content[locale] != null), 'missing_locale');
    const kind = checkEntry(document);
    for (const locale of locales) {
      const block = content[locale];
      if (block == null) continue;
      const valid = kind === 'hero'
        ? shape(block, ['kind', 'heading', 'emphasis', 'cta']) && text(block.emphasis, 100) && link(block.cta)
        : shape(block, ['kind', 'heading', 'body'], ['link', 'media']) && text(block.body, 1200) &&
          (block.link == null || link(block.link)) &&
          (block.media == null || shape(block.media, ['variant', 'alt']) && identifier(block.media.variant) &&
            text(block.media.alt, 180) && policy.isPublicVariant(document, block.media.variant));
      require(valid && block.kind === kind && text(block.heading, 120), 'invalid_content');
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
    return { revision: published.id, locale, block: structuredClone(published.content[locale]) };
  }

  async function dispatch(action, args, resolveGrant, confirmed) {
    require(inputs.has(action), 'unknown_operation');
    require(shape(args, inputs.get(action)), 'invalid_request');
    const { document, revision } = args;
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
        publishedRevision: state.published, audit: state.audit.slice(-50),
      });
      const proposal = find(state, revision);
      require(proposal, 'revision_not_found');
      checkContent(document, proposal.content, false);
      const current = find(state, state.published);
      const diff = locales.map(locale => ({
        locale, published: current?.content[locale] ?? null, proposed: proposal.content[locale] ?? null,
      }));
      return structuredClone({ version: state.version, revision, locales: diff,
        missingLocales: diff.filter(item => item.proposed === null).map(item => item.locale) });
    }

    require(confirmed, 'confirmation_required');
    const { expectedVersion, idempotencyKey: key } = args;
    require(idempotencyKey(key) && (revisionId(expectedVersion) || action === 'draft' && expectedVersion === null) &&
      (action === 'draft' || revisionId(revision)), 'invalid_request');
    const feature = action === 'draft' ? 'cms.authoring' : 'cms.publish';
    require(await policy.isEnabled?.(document, feature) === true, 'feature_disabled');
    const content = action === 'draft' && args.content != null
      ? { da: null, en: null, ...args.content }
      : null;
    // Include only normalized business arguments. Trust the host for confirmation and subject identity.
    const payload = new TextEncoder().encode(JSON.stringify(canonical({ action, expectedVersion, revision: revision ?? null, content })));
    const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', payload)), byte =>
      byte.toString(16).padStart(2, '0')).join('');

    for (let attempt = 0; attempt < 3; attempt++) {
      const state = (await store.read(document)) ?? empty();
      const existing = state.receipts.find(item => item.actor === actor.subject && item.key === key);
      if (existing) {
        require(existing.fingerprint === fingerprint, 'idempotency_key_reused');
        return structuredClone(existing.result);
      }
      require(state.version === expectedVersion, 'stale_version');
      const next = transition(document, state, action, revision, args.content);
      const result = { version: crypto.randomUUID(), revision: next.revision, publishedRevision: next.state.published };
      if (await store.compareExchange(document, state.version, {
        ...next.state, version: result.version,
        audit: [...state.audit, { action, revision: result.revision, actor: actor.subject, at: now() }],
        receipts: [...state.receipts, { actor: actor.subject, key, fingerprint, result }],
      })) return structuredClone(result);
    }
    throw new CmsError('write_conflict');
  }

  function transition(document, state, action, revision, content) {
    if (action === 'draft') {
      checkContent(document, content, false);
      const id = crypto.randomUUID();
      const draft = { id, content: structuredClone({ da: null, en: null, ...content }) };
      return { revision: id, state: { ...state, draft: id, approved: null, revisions: [...state.revisions, draft] } };
    }
    const target = find(state, revision);
    require(target, 'revision_not_found');
    checkContent(document, target.content, true);
    if (action === 'rollback') {
      require(state.published !== revision && state.audit.some(item => item.action === 'publish' && item.revision === revision),
        'invalid_transition');
      return { revision, state: { ...state, published: revision, approved: null } };
    }
    require(state.draft === revision, 'stale_revision');
    if (action === 'approve') {
      require(state.approved !== revision, 'invalid_transition');
      return { revision, state: { ...state, approved: revision } };
    }
    require(state.approved === revision, 'approval_required');
    require(state.published !== revision, 'invalid_transition');
    return { revision, state: { ...state, published: revision } };
  }

  return {
    readPublished,
    callApi: (action, args, grant) => dispatch(action, args, grant, true),
    callMcp: (tool, args, grant, confirmed) => {
      require(tool.startsWith('cms_v1_'), 'unknown_operation');
      return dispatch(tool.slice('cms_v1_'.length), args, grant, confirmed === true);
    },
  };
}
