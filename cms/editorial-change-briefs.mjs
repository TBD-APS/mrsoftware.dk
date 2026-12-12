import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { cmsSnapshotPages, sectionTitles } from './editorial-config.mjs';

const scope = { product: 'website', tenant: 'mr-software', site: 'private-change-briefs' };
const briefLimit = 64;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export async function editorialChangeBriefs(store, { action, input, subject, permissions, authoring }) {
  const write = action === 'change-brief';
  if (!permissions.includes(write ? 'edit' : 'read')) throw new CmsError('forbidden');
  if (write && !authoring) throw new CmsError('feature_disabled');
  const keys = write ? ['page', 'section', 'description', 'id'] : ['page'];
  if (!object(input) || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) {
    throw new CmsError('invalid_request');
  }
  const { page } = input;
  if (!cmsSnapshotPages.some(item => item.id === page)) throw new CmsError('unknown_entry');
  const document = { scope, entry: page };
  if (!write) return { briefs: (await store.read(document))?.briefs ?? [] };

  const { id, section } = input;
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (typeof id !== 'string' || !uuid.test(id) || section !== null && (typeof section !== 'string' || !Object.hasOwn(sectionTitles[page], section)) ||
      !description || description.length > 4000 || /[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f]/u.test(description)) {
    throw new CmsError('invalid_content');
  }
  const brief = { id, page, section, description, createdAt: new Date().toISOString() };
  // Each page has an independent private row. Its scope is never admitted by
  // the public CMS or its publication operations.
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await store.read(document);
    const briefs = state?.briefs ?? [];
    const existing = briefs.find(item => item.id === id);
    if (existing) {
      if (state.receipts.find(item => item.key === id)?.actor !== subject || existing.section !== section || existing.description !== description) {
        throw new CmsError('idempotency_key_reused');
      }
      return { brief: existing };
    }
    if (briefs.length >= briefLimit) throw new CmsError('brief_limit_reached');
    const next = {
      version: crypto.randomUUID(), revisions: [], audit: [],
      receipts: [...(state?.receipts ?? []), { key: id, actor: subject }], briefs: [brief, ...briefs],
    };
    if (await store.compareExchange(document, state?.version ?? null, next)) return { brief };
  }
  throw new CmsError('write_conflict');
}
