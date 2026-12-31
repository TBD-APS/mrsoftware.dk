export const statusLabels = {
  off: 'Ikke valgt', missing: 'Ikke startet', outdated: 'Forældet', pending: 'Venter', queued: 'Sendt', ready: 'Klar', failed: 'Mislykket',
};
const counted = ['ready', 'queued', 'pending', 'failed', 'outdated', 'missing'];
const countLabels = { ready: 'klar', queued: 'sendt', pending: 'venter', failed: 'mislykket', outdated: 'forældet', missing: 'ikke startet' };

// The table of the language overview. A row is an entry whose page has a chosen
// language, a column a language chosen for at least one page. A page without
// the language of a column has an "off" cell there.
export function languageMatrix({ targets, entries }) {
  const chosen = entries.filter(entry => entry.drafts.length);
  const locales = new Set(chosen.flatMap(entry => entry.drafts.map(draft => draft.locale)));
  const columns = targets.filter(target => locales.has(target.locale));
  const counts = Object.fromEntries(counted.map(status => [status, 0]));
  const rows = chosen.map(({ entry, drafts }) => ({
    entry,
    cells: columns.map(({ locale }) => {
      const draft = drafts.find(item => item.locale === locale);
      if (draft) counts[draft.status]++;
      return draft ?? { locale, status: 'off' };
    }),
  }));
  return { columns, rows, counts, unchosen: entries.length - chosen.length };
}

export function matrixSummary({ columns, counts }, total) {
  const parts = counted.filter(status => counts[status]).map(status => `${counts[status]} ${countLabels[status]}`);
  return [`${columns.length} af ${total} sprog er valgt`, ...parts].join(' · ');
}

function node(tag, text, attributes = {}) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

const livePreview = (entry, locale) => '/backoffice/cms/live/?' + new URLSearchParams({ entry, ...(locale && { draft: locale }) });

// The page that shows every part of the website against every chosen language.
// `call(action, body)` reaches the CMS API; `entries` maps an entry to its
// title and whether Live preview can open it.
export function mountLanguages(root, { call, entries, canRetry }) {
  const status = root.querySelector('[role="status"]');
  const error = root.querySelector('[role="alert"]');
  const region = root.querySelector('[data-languages-table]');
  const table = region.querySelector('table');
  const refresh = root.querySelector('[data-languages-refresh]');
  const queueNote = root.querySelector('[data-languages-queue]');
  const unchosenNote = root.querySelector('[data-languages-unchosen]');
  const help = root.querySelector('[data-languages-help]');
  const title = id => entries[id]?.title ?? id;
  let loading;
  let stale = false;

  function fail(text) {
    error.textContent = text;
    error.hidden = false;
  }

  async function retry(entry, target, button) {
    button.disabled = true;
    error.hidden = true;
    try {
      await call('languages-retry', { entry, locale: target.locale });
      await load();
      status.textContent = `${target.label} for ${title(entry)} er sat i kø igen. ` + status.textContent;
    } catch (failure) {
      // Another draft or another person got there first: show what is true now.
      if (failure.status === 404) {
        await load();
        fail('Der var ikke længere noget at prøve igen. Oversigten er hentet på ny.');
      } else {
        fail(failure.status === 401 ? 'Log ind igen for at prøve igen.'
          : failure.status === 403 ? 'Din konto kan ikke sætte oversættelser i kø.' : 'Oversættelsen kunne ikke sættes i kø. Prøv igen.');
        button.disabled = false;
      }
    }
  }

  function cell(entry, target, draft, attemptsLimit) {
    const item = node('td', '', { 'data-state': draft.status });
    const label = statusLabels[draft.status];
    if (draft.status === 'ready' && entries[entry]?.live) {
      item.append(node('a', label, { href: livePreview(entry, target.locale), 'aria-label': `${label}: åbn ${target.label} for ${title(entry)} i Live preview` }));
    } else if (draft.status === 'off') {
      item.append(node('span', '–', { 'aria-hidden': 'true' }), node('span', label, { class: 'visually-hidden' }));
    } else if (draft.status === 'failed') {
      item.append(node('span', draft.attempts >= attemptsLimit ? `${label} efter ${draft.attempts} forsøg` : label));
      if (canRetry) {
        const button = node('button', 'Prøv igen', { type: 'button', class: 'button secondary', 'aria-label': `Prøv ${target.label} for ${title(entry)} igen` });
        button.addEventListener('click', () => retry(entry, target, button));
        item.append(button);
      }
    } else item.append(node('span', label));
    return item;
  }

  function render(result) {
    const matrix = languageMatrix(result);
    const head = node('tr');
    head.append(node('th', 'Del af webstedet', { scope: 'col' }),
      ...matrix.columns.map(target => node('th', target.label, { scope: 'col', lang: 'da' })));
    const body = node('tbody');
    body.append(...matrix.rows.map(row => {
      const line = node('tr');
      const name = node('th', '', { scope: 'row' });
      if (entries[row.entry]?.live) name.append(node('a', title(row.entry), { href: livePreview(row.entry) }));
      else name.textContent = title(row.entry);
      line.append(name, ...row.cells.map((draft, index) => cell(row.entry, matrix.columns[index], draft, result.attemptsLimit)));
      return line;
    }));
    const header = node('thead');
    header.append(head);
    table.replaceChildren(header, body);
    region.hidden = help.hidden = !matrix.rows.length;
    status.textContent = matrix.rows.length ? matrixSummary(matrix, result.targets.length)
      : 'Der er ikke valgt sprog til nogen side endnu. Vælg dem under Redigér i Live preview.';
    const { limit, sending, waiting } = result.queue;
    queueNote.hidden = !(sending || waiting);
    queueNote.textContent = `Køen sender højst ${limit} tekststykker ad gangen: ${sending} er sendt, og ${waiting} venter. Mange sprog på mange sider tager derfor tid.`;
    unchosenNote.hidden = !matrix.rows.length || !matrix.unchosen;
    unchosenNote.textContent = matrix.unchosen === 1 ? '1 del af webstedet har ingen valgte sprog og vises ikke.'
      : `${matrix.unchosen} dele af webstedet har ingen valgte sprog og vises ikke.`;
  }

  async function read() {
    error.hidden = true;
    status.textContent = 'Henter sprog…';
    try {
      render(await call('languages', {}));
    } catch (failure) {
      status.textContent = '';
      region.hidden = help.hidden = queueNote.hidden = unchosenNote.hidden = true;
      fail(failure.status === 401 ? 'Log ind igen for at se sprogene.'
        : failure.code === 'feature_disabled' ? 'Oversættelseskøen er ikke slået til, så der er ingen oversættelseskladder at vise.'
          : failure.status === 403 ? 'Din konto har ikke adgang til sprogene.' : 'Sprogene kunne ikke hentes. Prøv igen.');
    }
  }

  // An answer that was on its way when something changed is read once more,
  // so a retried cell never shows the state from before the retry.
  function load() {
    if (loading) {
      stale = true;
      return loading;
    }
    refresh.disabled = true;
    loading = (async () => {
      do {
        stale = false;
        await read();
      } while (stale);
      loading = undefined;
      refresh.disabled = false;
    })();
    return loading;
  }

  refresh.addEventListener('click', load);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  return load();
}
