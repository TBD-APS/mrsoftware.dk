import { periodDays, subjectLabel } from './search-report.mjs';

// The CMS actions that change what a visitor reads. A draft or an approval does not.
export const publicationLabels = { publish: 'Tekst udgivet i CMS’et', rollback: 'Tidligere version sat tilbage i CMS’et', withdraw: 'Tekst taget af siden i CMS’et' };

// The pages that have a measured row in a stored period, by name.
export function trendPages(dataset) {
  const pages = new Map(dataset.filter(row => row.scope === 'page').map(row => [row.subject, subjectLabel(row)]));
  return Array.from(pages, ([subject, label]) => ({ subject, label })).sort((a, b) => a.label.localeCompare(b.label, 'da'));
}

// When the text of each page changed on the site: page address -> [{ action, at }].
// `events` is the CMS activity; `entryPages` names the addresses each CMS entry
// is shown on. An entry holds every language of its page and the audit trail
// does not say which language changed, so a date counts for all of its addresses.
export function publicationsByPage(events, entryPages) {
  const pages = new Map();
  for (const { entry, action, at } of events) {
    if (!Object.hasOwn(publicationLabels, action) || !Object.hasOwn(entryPages, entry)) continue;
    for (const url of entryPages[entry]) pages.set(url, [...pages.get(url) ?? [], { action, at }]);
  }
  return pages;
}

// One page across the stored periods, oldest first, with each publication put
// before the first period that ends on or after its day. `during` says the
// period below had already begun, so its figures mix the text before and after.
// A publication before the first stored period has nothing to be compared with
// and is left out. Days are UTC days.
export function pageTrend(dataset, subject, publications = []) {
  const periods = dataset.filter(row => row.scope === 'page' && row.subject === subject)
    .sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start));
  if (!periods.length) return { items: [], sameLength: true, overlapping: false };
  const marks = publications.map(mark => ({ ...mark, day: mark.at.slice(0, 10) }))
    .filter(mark => mark.day >= periods[0].start).sort((a, b) => a.at.localeCompare(b.at));
  const items = [];
  for (const row of periods) {
    while (marks.length && marks[0].day <= row.end) {
      const { action, day } = marks.shift();
      items.push({ kind: 'publication', action, day, during: day >= row.start });
    }
    items.push({ kind: 'period', row });
  }
  items.push(...marks.map(({ action, day }) => ({ kind: 'publication', action, day, during: false })));
  return {
    items, sameLength: periods.every(row => periodDays(row) === periodDays(periods[0])),
    // Two periods that share days count those days twice, so the rows are not a clean before and after.
    overlapping: periods.some((row, index) => index > 0 && row.start <= periods[index - 1].end),
  };
}

// The CMS activity holds only its newest actions across the whole website. When
// it was cut off, this is the day of the oldest action it still returned; an
// older publication is not in it. Null when nothing was cut off.
export const activityReach = ({ events, truncated }) => truncated && events.length ? events.at(-1).at.slice(0, 10) : null;

// Search Console's click rate is clicks per impression, so a row without a
// stored rate still has one when it was shown at least once.
export const clickRate = row => row.ctr ?? (row.impressions > 0 ? 100 * row.clicks / row.impressions : null);
