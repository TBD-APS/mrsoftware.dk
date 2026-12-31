import { ApiError } from './api.mjs';

// A withdrawal names no revision of its own: the server reports the published one it takes away.
export async function prepareEditorialAction(call, action, args) {
  const prepared = await call(action, args);
  if (prepared.status !== 'confirmation_required' || prepared.preview?.revision !== (args.revision ?? args.expectedPublishedRevision) ||
      prepared.preview.operation !== action || prepared.preview.expectedVersion !== args.expectedVersion ||
      typeof prepared.confirmationToken !== 'string') {
    throw new ApiError('', 409, 'stale_version');
  }
  return {
    preview: prepared.preview,
    body: { ...args, confirmationToken: prepared.confirmationToken, idempotencyKey: crypto.randomUUID() },
  };
}
