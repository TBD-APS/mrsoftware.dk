import { showRepositoryGraph } from './repository-graph.js';

function showVersionRows(section, apps, language, publishedDate) {
  const labels = section.dataset;
  const repositories = Object.keys(apps).sort((a, b) => a.localeCompare(b, language));
  const names = repositories.map(id => [id, id === 'website' ? labels.versionWebsite
    : id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')]);
  const list = section.querySelector('#version-list');
  const table = list.querySelector('tbody');
  for (const [id, name] of names) {
    const app = apps[id];
    const row = table.insertRow();
    row.dataset.versionApp = id;
    const title = document.createElement('th');
    title.scope = 'row';
    title.textContent = name;
    row.append(title);
    const number = row.insertCell();
    number.dataset.versionNumber = '';
    number.textContent = app.version ?? '—';
    const detail = row.insertCell();
    if (app.status === 'unreleased') detail.textContent = labels.versionUnreleased;
    else if (app.status === 'unavailable') {
      detail.textContent = app.version ? `${labels.versionLastKnown}. ${labels.versionUnavailable}.` : labels.versionUnavailable;
    } else {
      const time = document.createElement('time');
      time.dateTime = app.publishedAt;
      time.textContent = publishedDate.format(new Date(app.publishedAt));
      detail.append(time);
    }
  }
  list.hidden = false;
  showRepositoryGraph(names);
}

async function showAppVersions(section) {
  const update = section.querySelector('#version-update');
  const labels = section.dataset;
  const language = document.documentElement.lang;
  const checkedDate = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const publishedDate = new Intl.DateTimeFormat(language, { dateStyle: 'medium' });
  try {
    const response = await fetch('/api/app-versions', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Error('Snapshot unavailable');
    const snapshot = await response.json();
    const checkedAt = document.createElement('time');
    checkedAt.dateTime = snapshot.checkedAt;
    checkedAt.textContent = checkedDate.format(new Date(snapshot.checkedAt));
    update.replaceChildren(`${labels.versionUpdated}: `, checkedAt);
    if (snapshot.stale) update.append(`. ${labels.versionStale}`);

    showVersionRows(section, snapshot.apps, language, publishedDate);
  } catch {
    update.textContent = labels.versionFailed;
  }
}

const versions = document.querySelector('#versions');
if (versions) showAppVersions(versions);
