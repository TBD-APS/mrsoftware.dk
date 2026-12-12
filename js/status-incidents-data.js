export const incidentProducts = Object.freeze({
  website: 'MR Software', workslip: 'Workslip', tradey: 'Tradey', shippy: 'Shippy',
  roady: 'Roady', producey: 'Producey',
});
const statuses = new Set(['investigating', 'fixing', 'resolved']);
const hostReference = /[\p{L}\d-]+\.[\p{L}]{2,}|\b(?:\d{1,3}\.){3}\d{1,3}\b/u;
const issueOrCommitReference = /#\d+\b|\b[A-Z][A-Z0-9]+-\d+\b|\b[0-9a-fA-F]{7,40}\b/;

export function hasOnlyKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function plainCopy(text) {
  // Fail closed on common references. Editorial review covers sensitive meaning and names.
  return typeof text === 'string' && text.length > 0 && text.length <= 280 && text === text.trim()
    && !/[<>@\x60\/\\\p{C}\p{Zl}\p{Zp}]/u.test(text)
    && !hostReference.test(text) && !issueOrCommitReference.test(text);
}

function bilingualCopy(value) {
  return hasOnlyKeys(value, ['da', 'en']) && plainCopy(value.da) && plainCopy(value.en);
}

function validTimestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value.replace('Z', '.000Z');
}

export function isPublicIncident(incident) {
  if (!incident || typeof incident !== 'object') return false;
  const keys = ['product', 'status', 'updatedAt', 'impact'];
  const hasWorkaround = Object.hasOwn(incident, 'workaround');
  if (hasWorkaround) keys.push('workaround');
  return hasOnlyKeys(incident, keys) && typeof incident.product === 'string'
    && Object.hasOwn(incidentProducts, incident.product) && statuses.has(incident.status)
    && validTimestamp(incident.updatedAt) && bilingualCopy(incident.impact)
    && (!hasWorkaround || bilingualCopy(incident.workaround));
}
