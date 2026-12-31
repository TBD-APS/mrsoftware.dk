import { blockChanges } from './editorial-history.mjs';

export const allChoice = '';
export const actionLabels = {
  draft: 'Kladde gemt', approve: 'Godkendt', publish: 'Udgivet', rollback: 'Tidligere version sat tilbage', withdraw: 'Taget af siden',
};

// The audit trail holds the account, not a name. An account that is not on the
// Backoffice list of people is told apart by the end of its ID.
export const personKey = event => event.email ?? 'account:' + event.account;
export const personLabel = event => event.email ?? `Ukendt konto (…${event.account})`;

// The people in the list, by label, for the filter.
export function activityPeople(events) {
  const people = new Map(events.map(event => [personKey(event), personLabel(event)]));
  return Array.from(people, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'da'));
}

export const filterActivity = (events, { entry = allChoice, person = allChoice } = {}) =>
  events.filter(event => (entry === allChoice || event.entry === entry) && (person === allChoice || personKey(event) === person));

const pageBlocks = { hero: 'Top', story: 'Historie' };

// The texts a revision changed from the draft before it, per language, as
// [locale, line]. `preview` is the answer of the preview operation. A text the
// draft does not hold shows the page's own text, named here as "grundteksten".
export function revisionChanges(preview) {
  return (preview.parentDiff ?? []).flatMap(({ locale, published: before, proposed: after }) => {
    if (!after) return [];
    if (after.kind !== 'fields') {
      // A page holds its address and one block per place in its template.
      const pairs = after.kind !== 'page' ? [['', before, after]]
        : after.blocks.map((block, index) => [pageBlocks[block.content.kind] + ' · ', before?.blocks[index]?.content, block.content]);
      const address = after.kind === 'page' && (before?.path ?? '') !== after.path ? [['Adresse', before?.path ?? '', after.path]] : [];
      return [...address, ...pairs.flatMap(([place, old, next]) => blockChanges(old, next).map(([label, ...texts]) => [place + label, ...texts]))]
        .map(([label, old, next]) => [locale, `${label}: ${old || 'ingen'} → ${next || 'ingen'}`]);
    }
    const old = new Map(before?.fields.map(({ id, text }) => [id, text]));
    const next = new Map(after.fields.map(({ id, text }) => [id, text]));
    return [...new Set([...old.keys(), ...next.keys()])].flatMap(id => old.get(id) === next.get(id) ? []
      : [[locale, `${old.get(id) ?? 'grundteksten'} → ${next.get(id) ?? 'grundteksten'}`]]);
  });
}

const moment = new Intl.DateTimeFormat('da-DK', { dateStyle: 'long', timeStyle: 'short' });

function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

// The page that lists the newest changes on the website. `call(action, body)`
// reaches the CMS API; `entries` maps an entry to its title and whether Live
// preview can open it.
export function mountActivity(root, { call, scope, entries }) {
  const status = root.querySelector('[role="status"]');
  const error = root.querySelector('[role="alert"]');
  const list = root.querySelector('[data-activity-list]');
  const filters = root.querySelector('[data-activity-filters]');
  const [entry, person] = filters.querySelectorAll('select');
  const refresh = root.querySelector('[data-activity-refresh]');
  const note = root.querySelector('[data-activity-note]');
  const title = id => entries[id]?.title ?? id;
  let events = [];
  let loading = false;

  async function showChanges(event, button, region) {
    button.disabled = true;
    region.hidden = false;
    region.replaceChildren('Henter ændringer…');
    try {
      const preview = await call('preview', { document: { scope, entry: event.entry }, revision: event.revision });
      const changes = revisionChanges(preview);
      if (!changes.length) {
        region.replaceChildren('Teksten er den samme som i kladden før. Billeder og formatering vises ikke her.');
      } else {
        const lines = node('ul');
        lines.append(...changes.map(([locale, line]) => node('li', line, { lang: locale })));
        // The first draft of a part has no draft before it.
        region.replaceChildren(node('p', preview.info?.parent === null ? 'Første kladde af denne del:' : 'Ændret i forhold til kladden før:'), lines);
      }
      button.hidden = true;
    } catch {
      region.replaceChildren('Ændringerne kunne ikke hentes. Prøv igen.');
      button.disabled = false;
    }
  }

  function row(event) {
    const item = node('li');
    const heading = node('p');
    heading.append(node('strong', actionLabels[event.action]), ' · ' + title(event.entry));
    const meta = node('p', '', { class: 'card-meta' });
    meta.append(node('time', moment.format(new Date(event.at)), { datetime: event.at }), ' · ' + personLabel(event));
    item.append(heading, meta);
    if (event.reason) item.append(node('p', 'Begrundelse: ' + event.reason));
    const actions = node('p', '', { class: 'activity-actions' });
    if (event.revision && event.action !== 'withdraw') {
      const region = node('div', '', { class: 'activity-changes' });
      region.hidden = true;
      const button = node('button', 'Vis ændringer', { type: 'button', class: 'button secondary' });
      button.addEventListener('click', () => showChanges(event, button, region));
      actions.append(button);
      item.append(actions, region);
    } else item.append(actions);
    if (entries[event.entry]?.live) {
      actions.append(node('a', 'Åbn i Live preview', { class: 'button secondary', href: '/backoffice/cms/live/?entry=' + encodeURIComponent(event.entry) }));
    }
    if (!actions.childElementCount) actions.remove();
    return item;
  }

  function render() {
    const shown = filterActivity(events, { entry: entry.value, person: person.value });
    list.replaceChildren(...shown.map(row));
    status.textContent = !events.length ? 'Der er ikke gemt eller udgivet noget i CMS’et endnu.'
      : !shown.length ? 'Ingen handlinger passer til valget.'
        : shown.length === 1 ? '1 handling' : `${shown.length} handlinger`;
  }

  function options(select, all, choices) {
    const selected = select.value;
    select.replaceChildren(new Option(all, allChoice), ...choices.map(({ key, label }) => new Option(label, key)));
    if (choices.some(({ key }) => key === selected)) select.value = selected;
  }

  async function load() {
    if (loading) return;
    loading = refresh.disabled = true;
    error.hidden = true;
    status.textContent = 'Henter aktivitet…';
    try {
      const result = await call('activity', {});
      events = result.events;
      options(entry, 'Hele webstedet', [...new Set(events.map(event => event.entry))]
        .map(key => ({ key, label: title(key) })).sort((a, b) => a.label.localeCompare(b.label, 'da')));
      options(person, 'Alle', activityPeople(events));
      filters.hidden = !events.length;
      note.hidden = !result.truncated;
      render();
    } catch (failure) {
      status.textContent = '';
      error.textContent = failure.status === 401 ? 'Log ind igen for at se aktiviteten.'
        : failure.status === 403 ? 'Din konto har ikke adgang til aktiviteten.' : 'Aktiviteten kunne ikke hentes. Prøv igen.';
      error.hidden = false;
    } finally {
      loading = refresh.disabled = false;
    }
  }

  entry.addEventListener('change', render);
  person.addEventListener('change', render);
  refresh.addEventListener('click', load);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  return load();
}
