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

    for (const card of section.querySelectorAll('[data-version-app]')) {
      const app = snapshot.apps[card.dataset.versionApp];
      const number = card.querySelector('[data-version-number]');
      const detail = card.querySelector('[data-version-detail]');
      if (app.version) number.textContent = app.version;
      if (app.status === 'unreleased') detail.textContent = labels.versionUnreleased;
      else if (app.status === 'unavailable') {
        detail.textContent = app.version ? `${labels.versionLastKnown}. ${labels.versionUnavailable}.` : `${labels.versionUnavailable}.`;
      } else {
        const time = document.createElement('time');
        time.dateTime = app.publishedAt;
        time.textContent = publishedDate.format(new Date(app.publishedAt));
        detail.replaceChildren(time);
      }
    }
  } catch {
    update.textContent = labels.versionFailed;
  }
}

const versions = document.querySelector('#versions');
if (versions) showAppVersions(versions);
