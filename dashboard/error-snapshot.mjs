const day = 24 * 60 * 60 * 1000;
// A capture machine's clock may run slightly ahead of the reader's; only a larger lead is suspect.
const clockSkew = 5 * 60 * 1000;
const pilotApps = ['the-room', 'workslip'];
const severities = ['warning', 'error', 'critical'];
const sourceStates = ['missing', 'denied', 'incomplete'];
const issueStates = ['open', 'closed', 'duplicate'];

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z') ? value : null;
}

function metadata(source) {
  const state = source == null ? 'missing' : sourceStates.includes(source.state) ? source.state : 'incomplete';
  return { state, capturedAt: timestamp(source?.capturedAt) };
}

function normalizeLinear(source) {
  const meta = { ...metadata(source), scope: source?.scope === 'workslip-workspace' ? source.scope : null };
  if (source?.state !== 'verified' || !meta.capturedAt || !meta.scope || !Array.isArray(source.issues)) return meta;
  if (!source.issues.every(issue => issue && typeof issue.id === 'string' && /^[A-Z][A-Z0-9]{1,11}-[1-9]\d{0,8}$/.test(issue.id)
    && issueStates.includes(issue.state) && typeof issue.confirmed === 'boolean')) return meta;
  return { ...meta, state: 'verified', issues: source.issues.map(({ id, state, confirmed }) => ({ id, state, confirmed })) };
}

function normalizeAzure(source) {
  const apps = Array.isArray(source?.apps) ? pilotApps.filter(app => source.apps.includes(app)) : [];
  const coveredFrom = timestamp(source?.coveredFrom);
  const meta = { ...metadata(source), apps, coveredFrom };
  if (source?.state !== 'verified' || source.policy !== 'platformy-37+boney-313' || !meta.capturedAt || !coveredFrom
    || Date.parse(coveredFrom) >= Date.parse(meta.capturedAt) || !apps.length || apps.length !== source.apps.length
    || !Array.isArray(source.signals)) return meta;
  if (!source.signals.every(signal => signal && typeof signal.fingerprint === 'string' && /^[a-f0-9]{64}$/.test(signal.fingerprint)
    && apps.includes(signal.app) && severities.includes(signal.severity) && timestamp(signal.firstSeenAt)
    && Date.parse(signal.firstSeenAt) <= Date.parse(meta.capturedAt))) return meta;
  return { ...meta, state: 'verified', policy: source.policy,
    signals: source.signals.map(({ fingerprint, app, severity, firstSeenAt }) => ({ fingerprint, app, severity, firstSeenAt })) };
}

export function normalizeErrorSnapshot(snapshot, { allowSynthetic = false } = {}) {
  if (snapshot?.kind === 'synthetic' && !allowSynthetic) throw new Error('Synthetic error snapshots are for local tests only');
  if (snapshot?.version !== 1 || !['reviewed', 'synthetic'].includes(snapshot.kind)) return null;
  return { version: 1, kind: snapshot.kind, linear: normalizeLinear(snapshot.linear), azure: normalizeAzure(snapshot.azure) };
}

function currentSource(source, maxAge, now) {
  if (source.state !== 'verified') return source.state;
  const age = now - Date.parse(source.capturedAt);
  if (age < -clockSkew) return 'incomplete';
  return age >= maxAge ? 'stale' : 'verified';
}

export function errorOverview(snapshot, now = Date.now()) {
  const { linear, azure } = snapshot ?? { linear: normalizeLinear(), azure: normalizeAzure() };
  const linearState = currentSource(linear, day, now);
  const azureState = currentSource(azure, day / 4, now);
  const issues = new Set();
  const excluded = new Set();
  if (linearState === 'verified') {
    for (const issue of linear.issues) {
      if (issue.state !== 'open') excluded.add(issue.id);
      else if (issue.confirmed) issues.add(issue.id);
    }
  }

  const patterns = new Map();
  if (azureState === 'verified') {
    for (const { fingerprint, app, severity, firstSeenAt } of azure.signals) {
      if (!patterns.has(fingerprint)) patterns.set(fingerprint, { id: fingerprint.slice(0, 12), firstSeenAt, dimensions: [] });
      const pattern = patterns.get(fingerprint);
      if (Date.parse(firstSeenAt) < Date.parse(pattern.firstSeenAt)) pattern.firstSeenAt = firstSeenAt;
      if (!pattern.dimensions.some(dimension => dimension.app === app && dimension.severity === severity)) {
        pattern.dimensions.push({ app, severity });
      }
    }
  }

  return {
    synthetic: snapshot?.kind === 'synthetic',
    linear: { state: linearState, capturedAt: linear.capturedAt, scope: linear.scope,
      issues: [...issues].filter(id => !excluded.has(id)).sort() },
    azure: { state: azureState, capturedAt: azure.capturedAt, coveredFrom: azure.coveredFrom, apps: azure.apps,
      patterns: [...patterns.values()].sort((a, b) => Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt)) },
  };
}
