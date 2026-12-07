import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { editorialTextLimits, oppositeLocale, validateEditorialTranslation } from '../vendor/boney/cms-v1/translation.js';
import { translateTexts, TranslationError } from '../vendor/argos-translation/v1/translation.mjs';
import { createHomeEditorialCms, editorialEntries, editorialScope } from './editorial-home.mjs';
import { createD1EditorialStore } from './d1-store.mjs';
import { createConfirmation } from './confirmation.mjs';
import { findEditorialRevision, validateDraftMedia, withDraftMedia } from './editorial-media.mjs';
import { editorialPages, readFieldCatalogue } from './editorial-pages.mjs';

export const operations = new Map([
  ['read', { permission: 'read', schema: 'read', description: 'Read the editorial version and history. Use home-page or workslip-page to discover the editable text fields and bundled copy.' }],
  ['preview', { permission: 'read', schema: 'preview', description: 'Inspect the localized diff for an exact revision.' }],
  ['translate', { permission: 'edit', schema: 'translate', readOnly: true, description: 'Suggest translations for changed text fields. Use the returned locale and field texts in a draft for the same document version. Use the page catalogue field IDs, or heading, emphasis, cta-label, body and link-label for structured blocks.' }],
  ['draft', { permission: 'edit', schema: 'draft', description: 'Save localized content as an immutable draft. For a fields entry, send the complete list of text overrides per language, including any overrides that should be kept.' }],
  ['approve', { permission: 'publish', schema: 'revisionChange', description: 'Approve the exact current draft revision.' }],
  ['publish', { permission: 'publish', schema: 'revisionChange', description: 'Activate the exact approved revision.' }],
  ['rollback', { permission: 'publish', schema: 'rollback', description: 'Activate an earlier published revision with a reason.' }],
  ['withdraw', { permission: 'publish', schema: 'withdraw', description: 'Withdraw the currently published revision with a reason.' }],
]);

export function editorialPermissions(env, subject) {
  const isMapped = value => typeof value === 'string' && value.split(',').some(member => member.trim() === subject);
  const permissions = [];
  if (isMapped(env.CMS_EDITOR_SUBJECTS)) permissions.push('edit');
  if (isMapped(env.CMS_PUBLISHER_SUBJECTS)) permissions.push('publish');
  if (permissions.length) permissions.push('read');
  return permissions;
}

export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export const canTranslateEditorial = (env, permissions) =>
  env.CMS_AUTHORING_ENABLED === 'true' && permissions.includes('edit') &&
  Boolean(env.CMS_TRANSLATION_ORIGIN && env.CMS_TRANSLATION_TOKEN);

async function suggestTranslation(env, store, cms, grant, input) {
  const { entry } = input.document ?? {};
  if (!Object.hasOwn(editorialEntries, entry)) throw new CmsError('unknown_entry');
  if (!['da', 'en'].includes(input.sourceLocale)) throw new CmsError('invalid_request');
  const { version } = await cms.callApi('read', { document: input.document }, grant);
  const catalogue = Object.hasOwn(editorialPages, entry) ? (await readFieldCatalogue(env.ASSETS, entry)).fields : {};
  const kind = editorialEntries[entry];
  if (!validateEditorialTranslation(input, editorialTextLimits(kind, catalogue[input.sourceLocale]))) {
    throw new CmsError('invalid_request');
  }
  if (input.expectedVersion !== version) throw new CmsError('stale_version');
  const locale = oppositeLocale(input.sourceLocale);
  let texts;
  try {
    texts = await translateTexts({ origin: env.CMS_TRANSLATION_ORIGIN, token: env.CMS_TRANSLATION_TOKEN }, {
      from: input.sourceLocale, to: locale, texts: input.fields.map(field => field.text),
    });
  } catch (error) {
    if (error instanceof TranslationError) throw new CmsError(error.code);
    throw error;
  }
  const fields = input.fields.map(({ id }, index) => ({ id, text: texts[index].replace(/\s+/gu, ' ').trim() }));
  if (!validateEditorialTranslation({ ...input, sourceLocale: locale, fields }, editorialTextLimits(kind, catalogue[locale]))) {
    throw new CmsError('invalid_translation');
  }
  if (((await store.read(input.document))?.version ?? null) !== version) throw new CmsError('stale_version');
  return { version, locale, fields };
}

function withDraftFields(store, assets) {
  return {
    read: store.read,
    async compareExchange(document, version, next) {
      if (Object.hasOwn(editorialPages, document.entry)) {
        const { fields } = await readFieldCatalogue(assets, document.entry);
        const { content } = findEditorialRevision(next, next.draft);
        for (const [locale, block] of Object.entries(content)) {
          const known = new Set(fields[locale].map(field => field.id));
          if (block?.fields.some(field => !known.has(field.id))) throw new CmsError('invalid_content');
        }
      }
      return store.compareExchange(document, version, next);
    },
  };
}

export function editorialOperations(env, { subject, issuer, audience, origin, permissions }) {
  const store = createD1EditorialStore(env.EDITORIAL_CMS);
  const isEnabled = (_document, feature) => feature === 'cms.authoring'
    ? env.CMS_AUTHORING_ENABLED === 'true'
    : feature === 'cms.publish' && env.CMS_PUBLISH_ENABLED === 'true';
  const cms = createHomeEditorialCms(store, isEnabled);
  const grant = () => ({ subject, scope: editorialScope, permissions });
  const confirmation = createConfirmation(env.CMS_CONFIRMATION_KEY, [origin, issuer, audience, subject]);

  return async (transport, action, input) => {
    const operation = operations.get(action);
    if (!operation) throw new CmsError('unknown_operation');
    if (!permissions.includes(operation.permission)) throw new CmsError('forbidden');
    if (!object(input)) throw new CmsError('invalid_request');
    if (action === 'translate') {
      if (!canTranslateEditorial(env, permissions)) throw new CmsError('feature_disabled');
      return suggestTranslation(env, store, cms, grant, input);
    }
    const call = (engine, args) => transport === 'api'
      ? engine.callApi(action, args, grant)
      : engine.callMcp(`cms_v1_${action}`, args, grant, true);
    const engine = (storage, key, media) => action === 'draft'
      ? createHomeEditorialCms(withDraftFields(withDraftMedia(storage, subject, key, media), env.ASSETS), isEnabled)
      : createHomeEditorialCms(storage, isEnabled);
    if (operation.permission === 'read') {
      const result = await call(cms, input);
      if (action === 'read' && Object.hasOwn(editorialPages, input.document.entry)) {
        return { ...result, page: await readFieldCatalogue(env.ASSETS, input.document.entry) };
      }
      return result;
    }
    if (transport === 'api' && action === 'draft') {
      const { media, ...args } = input;
      const changes = media === undefined ? undefined : await validateDraftMedia(env.EDITORIAL_CMS_MEDIA, args.document?.entry, media);
      return call(engine(store, args.idempotencyKey, changes), args);
    }

    const { confirmationToken, idempotencyKey, ...args } = input;
    const intent = { transport, action, args };
    if (Object.hasOwn(input, 'confirmationToken')) {
      await confirmation.verify(intent, confirmationToken);
      return call(engine(store, idempotencyKey), { ...args, idempotencyKey });
    }

    // Run the same business transition against a request-local snapshot to inspect it.
    // Only the confirmed call can compare-and-exchange the authoritative row.
    let before;
    let after;
    const key = Object.hasOwn(input, 'idempotencyKey') ? idempotencyKey : crypto.randomUUID();
    const inspection = engine({
      async read(document) { before = await store.read(document); return before; },
      async compareExchange(_document, _version, next) { after = next; return true; },
    }, key);
    const result = await call(inspection, { ...args, idempotencyKey: key });
    if (!after) return { recorded: result };
    const published = findEditorialRevision(before, before?.published);
    const proposed = action === 'withdraw' ? null : findEditorialRevision(after, result.revision);
    return {
      status: 'confirmation_required',
      ...await confirmation.issue(intent),
      preview: {
        operation: action, document: args.document, expectedVersion: args.expectedVersion,
        revision: action === 'draft' ? null : result.revision,
        publishedRevision: before?.published ?? null,
        reason: args.reason ?? null,
        ...(published?.media || proposed?.media ? { media: { published: published?.media ?? null, proposed: proposed?.media ?? null } } : {}),
        locales: ['da', 'en'].map(locale => ({ locale, published: published?.content[locale] ?? null, proposed: proposed?.content[locale] ?? null })),
      },
    };
  };
}
