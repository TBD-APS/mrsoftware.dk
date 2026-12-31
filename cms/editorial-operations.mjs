import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { editorialTextLimits, oppositeLocale, validateEditorialTranslation } from '../vendor/boney/cms-v1/translation.js';
import { translateTexts, TranslationError } from '../vendor/argos-translation/v1/translation.mjs';
import { createHomeEditorialCms, editorialEntries, editorialScope } from './editorial-home.mjs';
import { createD1EditorialStore } from './d1-store.mjs';
import { createConfirmation } from './confirmation.mjs';
import { findEditorialRevision, validateDraftMedia, withDraftMedia } from './editorial-media.mjs';
import { withLatestDraftPublication } from './editorial-publication.mjs';
import { editorialPages, readFieldCatalogue } from './editorial-pages.mjs';
import { editorialFieldFormat, hasEditorialFormatting, validEditorialFormatting } from './editorial-formatting.mjs';
import { editorialChangeBriefs } from './editorial-change-briefs.mjs';
import { editorialActivity } from './editorial-activity.mjs';
import { canAskForPictures, copyPicture, findPictures, wishLimit } from './filey-pictures.mjs';
import { createArgosQueue, queueTranslationConfigured, validArgosJobId } from './argos-queue.mjs';
import { translationJobs } from './translation-jobs.mjs';
import { acceptLocaleDraftReply, dispatchLocaleDrafts, localeDraftMatrix, localeDraftOverview, localeQueueHasWork, prepareLocaleDrafts, retryLocaleDraft, validatedTargetLocales } from './editorial-locale-drafts.mjs';

export const operations = new Map([
  ['read', { permission: 'read', schema: 'read', description: 'Read the editorial version and history. Use home-page or workslip-page to discover the editable text fields and bundled copy.' }],
  ['preview', { permission: 'read', schema: 'preview', description: 'Inspect the localized diff for an exact revision.' }],
  ['translate', { permission: 'edit', schema: 'translate', readOnly: true, description: 'Suggest translations for changed text fields. Use the returned locale and field texts in a draft for the same document version. Use the page catalogue field IDs, or heading, emphasis, cta-label, body and link-label for structured blocks.' }],
  ['translation-start', { permission: 'edit', schema: 'translate', queue: true, description: 'Queue an Argos suggestion for the exact document version and client-generated job ID.' }],
  ['translation-status', { permission: 'edit', readOnly: true, queue: true, description: 'Read your queued translation’s status without changing the draft.' }],
  ['translation-collect', { permission: 'edit', queue: true, description: 'Advance pending queue processing and return your suggestion, without editing the draft or publishing.' }],
  ['pictures', { permission: 'edit', readOnly: true, pictures: true,
    input: { required: ['document', 'wish'], properties: { wish: { type: 'string', maxLength: wishLimit } } },
    description: 'Find pictures a person has approved in Filey for this entry. Send what the person asked for, in Danish or English. match says whether the pictures fit the wish, fit the entry, or are the newest because nothing else was found. It cannot draw a new picture.' }],
  ['picture-copy', { permission: 'edit', pictures: true,
    input: { required: ['document', 'picture'], properties: { picture: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } } },
    description: 'Copy one picture the person chose from cms_v1_pictures into the CMS and get its media key. Nothing on the website changes. Send the key in a draft as media.image with a Danish and an English description.' }],
  ['draft', { permission: 'edit', schema: 'draft', description: 'Save localized content as an immutable draft. For a fields entry, send the complete list of text overrides per language. When Argos is enabled, translationLocales selects the additional drafts generated from the Danish text.' }],
  ['approve', { permission: 'publish', schema: 'revisionChange', description: 'Approve the exact current draft revision.' }],
  ['publish', { permission: 'publish', schema: 'revisionChange', description: 'Activate the exact approved revision.' }],
  ['rollback', { permission: 'publish', schema: 'rollback', description: 'Activate an earlier published revision with a reason.' }],
  ['withdraw', { permission: 'publish', schema: 'withdraw', description: 'Withdraw the currently published revision with a reason.' }],
]);

export function editorialPermissions(env, subject) {
  const isMapped = value => typeof value === 'string' && typeof subject === 'string' && value.split(',').some(member => member.trim().toLowerCase() === subject.toLowerCase());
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

const queueEnabled = env => env.CMS_AUTHORING_ENABLED === 'true' && queueTranslationConfigured(env);
export const canQueueEditorial = (env, permissions) => permissions.includes('edit') && queueEnabled(env);

async function translationInput(env, cms, grant, input) {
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
  return { version, locale: oppositeLocale(input.sourceLocale), kind, catalogue };
}

async function suggestTranslation(env, store, cms, grant, input) {
  const { version, locale, kind, catalogue } = await translationInput(env, cms, grant, input);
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

const fieldTexts = block => block?.kind === 'fields' ? new Map(block.fields.map(field => [field.id, field.text]))
  : new Map(block?.kind === 'story' ? [['body', block.body]] : []);
const formatFingerprint = value => JSON.stringify(value, (_key, member) => object(member)
  ? Object.fromEntries(Object.keys(member).sort().map(key => [key, member[key]])) : member);

function withDraftFields(store, env, { subject, key, targets, localized, formatting }) {
  const localeFingerprint = targets === undefined ? null : JSON.stringify(targets);
  const formattingFingerprint = formatting === undefined ? null : formatFingerprint(formatting);
  let previous;
  return {
    async read(document) {
      const state = await store.read(document);
      const receipt = state?.receipts.find(item => item.actor === subject && item.key === key);
      if (receipt && ((receipt.localeFingerprint ?? null) !== localeFingerprint ||
          formatFingerprint(JSON.parse(receipt.formattingFingerprint ?? 'null')) !== (formattingFingerprint ?? 'null'))) throw new CmsError('idempotency_key_reused');
      previous = findEditorialRevision(state, state?.draft ?? state?.published);
      return state;
    },
    async compareExchange(document, version, next) {
      const draft = findEditorialRevision(next, next.draft);
      const fields = Object.hasOwn(editorialPages, document.entry) ? (await readFieldCatalogue(env.ASSETS, document.entry)).fields : null;
      if (formatting !== undefined && (!object(formatting) || Object.keys(formatting).some(locale => !['da', 'en'].includes(locale)))) {
        throw new CmsError('invalid_content');
      }
      const saved = {};
      for (const [locale, block] of Object.entries(draft.content)) {
        if (fields) {
          const known = new Set(fields[locale].map(field => field.id));
          if (block?.fields.some(field => !known.has(field.id))) throw new CmsError('invalid_content');
        }
        const texts = fieldTexts(block);
        const before = fieldTexts(previous?.content[locale]);
        const source = formatting === undefined ? previous?.formatting?.[locale] ?? {} : formatting[locale] ?? {};
        if (formatting !== undefined && Object.hasOwn(formatting, locale) && !object(formatting[locale])) throw new CmsError('invalid_content');
        const marks = Object.entries(source).flatMap(([id, value]) => {
          const text = texts.get(id);
          if (formatting === undefined && text !== before.get(id)) return [];
          if (!validEditorialFormatting(text, value, editorialFieldFormat(document.entry, id, fields?.[locale]))) {
            if (formatting !== undefined) throw new CmsError('invalid_content');
            return [];
          }
          return hasEditorialFormatting(value) ? [[id, value]] : [];
        });
        if (marks.length) saved[locale] = Object.fromEntries(marks);
      }
      if (Object.keys(saved).length) draft.formatting = saved;
      if (localeFingerprint !== null) next.receipts.at(-1).localeFingerprint = localeFingerprint;
      if (formattingFingerprint !== null) next.receipts.at(-1).formattingFingerprint = formattingFingerprint;
      const translation = localized && Object.hasOwn(editorialEntries, document.entry)
        ? await prepareLocaleDrafts(env, document.entry, draft, fields?.da, targets) : undefined;
      return store.compareExchange(document, version, next, translation);
    },
  };
}

function editorialTranslationJobs(env, store, subject) {
  return translationJobs(env, { subject,
    async readVersion(entry) { return (await store.read({ scope: editorialScope, entry }))?.version ?? null; },
    async validateResult(entry, expectedVersion, locale, fields) {
      if (!Object.hasOwn(editorialEntries, entry)) return false;
      const catalogue = Object.hasOwn(editorialPages, entry) ? (await readFieldCatalogue(env.ASSETS, entry)).fields : {};
      return validateEditorialTranslation({ document: { scope: editorialScope, entry }, expectedVersion, sourceLocale: locale, fields }, editorialTextLimits(editorialEntries[entry], catalogue[locale]));
    },
    acceptLocaleReply: reply => acceptLocaleDraftReply(env, reply),
  });
}

export async function maintainEditorialTranslations(env) {
  if (!queueEnabled(env) || !await localeQueueHasWork(env)) return;
  const transport = createArgosQueue(env);
  const jobs = editorialTranslationJobs(env, createD1EditorialStore(env.EDITORIAL_CMS));
  for (let count = 0; count < 10; count++) {
    if (!await jobs.processReply(transport)) break;
  }
  await dispatchLocaleDrafts(env, transport);
}

export function editorialOperations(env, { subject, issuer, audience, origin, permissions }) {
  const store = createD1EditorialStore(env.EDITORIAL_CMS);
  const isEnabled = (_document, feature) => feature === 'cms.authoring'
    ? env.CMS_AUTHORING_ENABLED === 'true'
    : feature === 'cms.publish' && env.CMS_PUBLISH_ENABLED === 'true';
  const cms = createHomeEditorialCms(store, isEnabled);
  const grant = () => ({ subject, scope: editorialScope, permissions });
  const confirmation = createConfirmation(env.CMS_CONFIRMATION_KEY, [origin, issuer, audience, subject]);
  const localized = canQueueEditorial(env, permissions);
  const validateTargets = (entry, targets) => {
    if (targets === undefined) return undefined;
    if (!localized) throw new CmsError('feature_disabled');
    if (!Object.hasOwn(editorialEntries, entry)) throw new CmsError('unknown_entry');
    return validatedTargetLocales(targets);
  };

  return async (transport, action, input) => {
    if (transport === 'api' && (action === 'change-brief' || action === 'change-briefs')) {
      return editorialChangeBriefs(store, { action, input, subject, permissions, authoring: env.CMS_AUTHORING_ENABLED === 'true' });
    }
    if (transport === 'api' && action === 'activity') return editorialActivity(store, env, { input, permissions });
    // The Backoffice language overview: every part against every chosen language.
    if (transport === 'api' && (action === 'languages' || action === 'languages-retry')) {
      const retry = action === 'languages-retry';
      if (!permissions.includes(retry ? 'edit' : 'read')) throw new CmsError('forbidden');
      if (!object(input) || Object.keys(input).sort().join() !== (retry ? 'entry,locale' : '') ||
          Object.values(input).some(value => typeof value !== 'string')) throw new CmsError('invalid_request');
      if (!queueEnabled(env)) throw new CmsError('feature_disabled');
      return retry ? retryLocaleDraft(env, input.entry, input.locale) : localeDraftMatrix(env);
    }
    const operation = operations.get(action);
    if (!operation) throw new CmsError('unknown_operation');
    if (!permissions.includes(operation.permission)) throw new CmsError('forbidden');
    if (!object(input)) throw new CmsError('invalid_request');
    if (operation.queue) {
      if (!localized) throw new CmsError('feature_disabled');
      const jobs = editorialTranslationJobs(env, store, subject);
      const { confirmationToken, ...args } = input;
      if (!validArgosJobId(args.jobId)) throw new CmsError('invalid_request');
      if (action === 'translation-status') {
        if (Object.keys(input).length !== 1) throw new CmsError('invalid_request');
        return jobs.status(args.jobId);
      }
      if (action === 'translation-collect' && Object.keys(args).length !== 1) throw new CmsError('invalid_request');
      const intent = { transport, action, args };
      const { jobId, ...translationArgs } = args;
      const prepared = action === 'translation-start' ? await translationInput(env, cms, grant, translationArgs) : null;
      if (transport === 'mcp') {
        if (confirmationToken === undefined) {
          if (action === 'translation-collect') await jobs.status(args.jobId);
          return { status: 'confirmation_required', ...await confirmation.issue(intent), preview: { operation: action, jobId: args.jobId, ...(prepared && { document: args.document, version: prepared.version, locale: prepared.locale }) } };
        }
        await confirmation.verify(intent, confirmationToken);
      }
      if (action === 'translation-collect') return jobs.collect(args.jobId);
      return jobs.submit({ ...args, ...prepared });
    }
    if (operation.pictures) {
      if (!canAskForPictures(env, permissions)) throw new CmsError(env.CMS_AUTHORING_ENABLED === 'true' ? 'pictures_not_connected' : 'feature_disabled');
      const { document, ...args } = input;
      const [name] = operation.input.required.filter(key => key !== 'document');
      if (Object.keys(args).length !== 1 || typeof args[name] !== 'string') throw new CmsError('invalid_request');
      await cms.callApi('read', { document }, grant);
      return action === 'pictures' ? findPictures(env, document.entry, args.wish) : copyPicture(env, document.entry, args.picture);
    }
    if (action === 'translate') {
      if (!canTranslateEditorial(env, permissions)) throw new CmsError('feature_disabled');
      return suggestTranslation(env, store, cms, grant, input);
    }
    const call = (engine, args) => transport === 'api'
      ? engine.callApi(action, args, grant)
      : engine.callMcp(`cms_v1_${action}`, args, grant, true);
    const engine = (storage, key, media, targets, formatting) => {
      const selected = action === 'draft'
        ? withDraftFields(withDraftMedia(storage, subject, key, media), env, { subject, key, targets, localized, formatting })
        : storage;
      return createHomeEditorialCms(action === 'publish' ? withLatestDraftPublication(selected) : selected, isEnabled);
    };
    if (operation.permission === 'read') {
      const result = await call(cms, input);
      if (action === 'read') {
        const { entry } = input.document;
        if (Object.hasOwn(editorialPages, entry)) result.page = await readFieldCatalogue(env.ASSETS, entry);
        if (queueEnabled(env) && Object.hasOwn(editorialEntries, entry)) {
          result.translationDrafts = await localeDraftOverview(env, entry, result.draft);
        }
      }
      if (transport === 'api' && action === 'preview') {
        const state = await store.read(input.document);
        if (state?.version !== result.version) throw new CmsError('stale_version');
        const formatting = findEditorialRevision(state, input.revision)?.formatting;
        const publishedFormatting = findEditorialRevision(state, state.published)?.formatting;
        if (formatting || publishedFormatting) return { ...result, formatting: formatting ?? {}, publishedFormatting: publishedFormatting ?? {} };
      }
      return result;
    }
    if (transport === 'api' && action === 'draft') {
      const { media, translationLocales, formatting, ...args } = input;
      const targets = validateTargets(args.document?.entry, translationLocales);
      const changes = media === undefined ? undefined : await validateDraftMedia(env.EDITORIAL_CMS_MEDIA, args.document?.entry, media);
      return call(engine(store, args.idempotencyKey, changes, targets, formatting), args);
    }

    const { confirmationToken, idempotencyKey, ...args } = input;
    const { translationLocales, media, ...draftArgs } = args;
    const changes = action === 'draft' && media !== undefined ? await validateDraftMedia(env.EDITORIAL_CMS_MEDIA, args.document?.entry, media) : undefined;
    const targets = action === 'draft' ? validateTargets(args.document?.entry, translationLocales) : undefined;
    const forwarded = action === 'draft' ? draftArgs : args;
    const intent = { transport, action, args };
    if (Object.hasOwn(input, 'confirmationToken')) {
      await confirmation.verify(intent, confirmationToken);
      return call(engine(store, idempotencyKey, changes, targets), { ...forwarded, idempotencyKey });
    }

    // Run the same business transition against a request-local snapshot to inspect it.
    // Only the confirmed call can compare-and-exchange the authoritative row.
    let before;
    let after;
    const key = Object.hasOwn(input, 'idempotencyKey') ? idempotencyKey : crypto.randomUUID();
    const inspection = engine({
      async read(document) { before = await store.read(document); return before; },
      async compareExchange(_document, _version, next) { after = next; return true; },
    }, key, changes, targets);
    const result = await call(inspection, { ...forwarded, idempotencyKey: key });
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
        ...(targets && { translationLocales: targets }),
        ...(published?.media || proposed?.media ? { media: { published: published?.media ?? null, proposed: proposed?.media ?? null } } : {}),
        locales: ['da', 'en'].map(locale => ({ locale, published: published?.content[locale] ?? null, proposed: proposed?.content[locale] ?? null })),
      },
    };
  };
}
