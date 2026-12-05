import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { createHomeEditorialCms, editorialScope } from './editorial-home.mjs';
import { createD1EditorialStore } from './d1-store.mjs';
import { createConfirmation } from './confirmation.mjs';

export const operations = new Map([
  ['read', { permission: 'read', schema: 'read', description: 'Read the editorial version and history.' }],
  ['preview', { permission: 'read', schema: 'preview', description: 'Inspect the localized diff for an exact revision.' }],
  ['draft', { permission: 'edit', schema: 'draft', description: 'Save localized content as an immutable draft.' }],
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
    const call = (engine, args) => transport === 'api'
      ? engine.callApi(action, args, grant)
      : engine.callMcp(`cms_v1_${action}`, args, grant, true);
    if (operation.permission === 'read' || (transport === 'api' && action === 'draft')) return call(cms, input);

    const { confirmationToken, idempotencyKey, ...args } = input;
    const intent = { transport, action, args };
    if (Object.hasOwn(input, 'confirmationToken')) {
      await confirmation.verify(intent, confirmationToken);
      return call(cms, { ...args, idempotencyKey });
    }

    // Run the same business transition against a request-local snapshot to inspect it.
    // Only the confirmed call can compare-and-exchange the authoritative row.
    let before;
    let after;
    const inspection = createHomeEditorialCms({
      async read(document) { before = await store.read(document); return before; },
      async compareExchange(_document, _version, next) { after = next; return true; },
    }, isEnabled);
    const result = await call(inspection, { ...args, idempotencyKey: Object.hasOwn(input, 'idempotencyKey') ? idempotencyKey : crypto.randomUUID() });
    if (!after) return { recorded: result };
    const published = before?.revisions.find(revision => revision.info.id === before.published)?.content;
    const proposed = action === 'withdraw' ? null : after.revisions.find(revision => revision.info.id === result.revision)?.content;
    return {
      status: 'confirmation_required',
      ...await confirmation.issue(intent),
      preview: {
        operation: action, document: args.document, expectedVersion: args.expectedVersion,
        revision: action === 'draft' ? null : result.revision,
        publishedRevision: before?.published ?? null,
        reason: args.reason ?? null,
        locales: ['da', 'en'].map(locale => ({ locale, published: published?.[locale] ?? null, proposed: proposed?.[locale] ?? null })),
      },
    };
  };
}
