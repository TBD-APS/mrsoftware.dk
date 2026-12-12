import { CmsError } from '../vendor/boney/cms-v1/worker.js';

// Website publication always advances the latest reviewed draft. An older
// approved revision can still be previewed, while earlier publications use
// the separate rollback operation and its published-revision guard.
export function withLatestDraftPublication(store) {
  return {
    read: store.read,
    compareExchange(document, expectedVersion, next) {
      if (next.draft !== next.published) throw new CmsError('stale_revision');
      return store.compareExchange(document, expectedVersion, next);
    },
  };
}
