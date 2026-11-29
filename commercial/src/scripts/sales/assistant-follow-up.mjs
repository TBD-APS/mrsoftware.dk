// The voice provider receives only propose(). The application owns confirmation
// and never hands a write-capable callback or an arbitrary URL to the provider.
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1000-01-01') return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
};

const danishDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' });
const weekdays = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
function dateFromTool(value, now) {
  if (validDate(value)) return value;
  if (typeof value !== 'string' || value.length > 30) return null;
  const phrase = value.trim().toLowerCase();
  const parts = Object.fromEntries(danishDate.formatToParts(now).map(({ type, value }) => [type, value]));
  const local = new Date(parts.year + '-' + parts.month + '-' + parts.day + 'T00:00:00Z');
  const day = phrase.startsWith('på ') ? weekdays.indexOf(phrase.slice(3)) : -1;
  const offset = phrase === 'i dag' ? 0 : phrase === 'i morgen' ? 1
    : day < 0 ? null : (day - local.getUTCDay() + 7) % 7 || 7;
  if (offset === null) return null;
  local.setUTCDate(local.getUTCDate() + offset);
  return local.toISOString().slice(0, 10);
}

export function createFollowUpAction({ opportunity, api, showProposal, now = () => new Date() }) {
  const { id, title, revision, stage } = opportunity;
  let pending = null, busy = false, saved = false, closed = false;

  function propose(input) {
    if (closed || saved || busy || ['won', 'lost'].includes(stage)) return 'Handlingen er ikke tilgængelig på denne salgsmulighed.';
    if (pending) {
      pending = null;
      showProposal(null);
      return 'Den tidligere handling er annulleret. Bed William om at gentage ønsket.';
    }
    const date = input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length === 1
      ? dateFromTool(input.date, now()) : null;
    if (!date) {
      return 'Bed om en entydig dato. Intet er gemt.';
    }
    pending = Object.freeze({ title, date });
    showProposal(pending);
    return 'Foreslået dato: ' + date + '. Bed William bekræfte på skærmen. Intet er gemt endnu.';
  }

  async function confirm(proposal) {
    if (closed || busy || !pending || proposal !== pending) return null;
    const { date } = pending;
    pending = null;
    busy = true;
    showProposal(null);
    try {
      const { item } = await api('/api/backoffice/opportunities/' + encodeURIComponent(id) + '/assistant-follow-up', {
        method: 'POST', body: { revision, nextFollowUp: date },
      });
      saved = true;
      return item;
    } finally {
      busy = false;
    }
  }

  function cancel() { pending = null; showProposal(null); }
  function close() { closed = true; cancel(); }
  return { propose, confirm, cancel, close };
}
