import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasOnlyKeys, isPublicIncident } from '../js/status-incidents-data.js';

export function compilePublicIncidents(source) {
  if (!Array.isArray(source)) throw Error('The approved incident list must be an array.');
  return source.map((entry, index) => {
    const reject = () => Error(`Public incident entry ${index + 1} is invalid or lacks editorial approval.`);
    if (entry?.audience !== 'public' || entry.approval !== 'approved') throw reject();

    const { audience, approval, ...incident } = entry;
    if (Object.hasOwn(incident, 'workaround')) {
      const workaround = incident.workaround;
      if (!hasOnlyKeys(workaround, ['verified', 'text']) || workaround.verified !== true) throw reject();
      incident.workaround = workaround.text;
    }
    if (!isPublicIncident(incident)) throw reject();
    return incident;
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function buildPublicIncidents(root) {
  // Both the production asset uploader and the local HTTP server exclude this input.
  const source = await readFile(join(root, 'tools/.status-incidents/approved.json'), 'utf8');
  let entries;
  try {
    entries = JSON.parse(source);
  } catch {
    throw Error('The approved incident list is invalid JSON.');
  }
  return JSON.stringify(compilePublicIncidents(entries), null, 2) + '\n';
}
