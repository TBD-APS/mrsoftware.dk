import { showRepositoryGraph } from './repository-graph.js';
import { showReleaseHistory } from './release-history.js';

function showVersionRows(section, apps, names, publishedDate, selectHistory) {
  const labels = section.dataset;
  const list = section.querySelector('#version-list');
  const table = list.querySelector('tbody');
  for (const [id, name] of names) {
    const app = apps[id];
    const row = table.insertRow();
    row.dataset.versionApp = id;
    const title = document.createElement('th');
    title.scope = 'row';
    const link = document.createElement('a');
    link.href = '#release-history';
    link.textContent = name;
    link.addEventListener('click', () => selectHistory(id));
    title.append(link);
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
}

async function showLiveWebsiteVersion() {
  const display = document.querySelector('#live-website-version');
  const response = await fetch('/api/version', { signal: AbortSignal.timeout(6000) });
  if (!response.ok) return;
  const { version } = await response.json();
  if (typeof version !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version)) return;
  display.querySelector('strong').textContent = version;
  display.hidden = false;
}

async function showAppVersions(section) {
  const update = section.querySelector('#version-update');
  const labels = section.dataset;
  const language = document.documentElement.lang;
  const history = document.querySelector('#release-history');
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

    const names = Object.keys(snapshot.apps).map(id => [id, id === 'website' ? labels.versionWebsite
      : id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')])
      .sort(([, a], [, b]) => a.localeCompare(b, language));
    const selectHistory = showReleaseHistory(history, names, snapshot, language, publishedDate);
    showVersionRows(section, snapshot.apps, names, publishedDate, selectHistory);
    showRepositoryGraph(names);
    if (['#release-history', '#repository-graph'].includes(location.hash)) {
      document.getElementById(location.hash.slice(1)).scrollIntoView({ behavior: 'instant' });
    }
  } catch {
    update.textContent = labels.versionFailed;
    history.querySelector('#release-history-message').textContent = history.dataset.historyUnavailable;
  }
}

const versions = document.querySelector('#versions');
if (versions) {
  showAppVersions(versions);
  showLiveWebsiteVersion().catch(() => {});
}
