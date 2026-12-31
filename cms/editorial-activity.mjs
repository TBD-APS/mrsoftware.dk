import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { peopleSettings } from '../commercial/server/identity.mjs';
import { editorialEntries, editorialScope } from './editorial-home.mjs';
import { choicesEntry } from './editorial-choices.mjs';

// Like `read`, the overview takes the latest 50 audit entries of each entry.
const entryLimit = 50;
export const activityLimit = 200;
const actions = new Set(['draft', 'approve', 'publish', 'rollback', 'withdraw']);
const text = value => typeof value === 'string' && value.length > 0;

// The newest changes across every entry of the website: who saved, approved,
// published, put back or took off what, and why. The audit trail records the
// Authy subject of the signed-in account, also for a change made over MCP, so
// the overview names the account and cannot tell which client it used. A
// subject on BACKOFFICE_PEOPLE is shown by its work email; any other account
// only by the end of its subject.
export async function editorialActivity(store, env, { input, permissions }) {
  if (!permissions.includes('read')) throw new CmsError('forbidden');
  if (input === null || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) throw new CmsError('invalid_request');
  const people = peopleSettings(env)?.people ?? new Map();
  const events = [];
  for (const { entry, audit } of await store.audits(editorialScope)) {
    if (!Object.hasOwn(editorialEntries, entry) && entry !== choicesEntry) continue;
    for (const item of audit.slice(-entryLimit)) {
      if (!actions.has(item?.action) || !text(item.at) || !text(item.actor)) continue;
      events.push({
        entry, action: item.action, revision: text(item.revision) ? item.revision : null, at: item.at,
        reason: text(item.reason) ? item.reason : null,
        email: people.get(item.actor.toLowerCase()) ?? null, account: item.actor.slice(-4).toLowerCase(),
      });
    }
  }
  // Timestamps are ISO 8601 in UTC, so text order is time order. The sort is
  // stable: entries written in the same millisecond keep their audit order.
  events.reverse().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { events: events.slice(0, activityLimit), truncated: events.length > activityLimit };
}
