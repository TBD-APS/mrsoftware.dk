function renderRelease(release, language, dateFormat, noNotes, open) {
  const entry = document.createElement('details');
  entry.className = 'release-entry';
  entry.open = open;
  const heading = document.createElement('summary');
  const version = document.createElement('strong');
  version.textContent = release.version;
  const date = document.createElement('time');
  date.dateTime = release.publishedAt;
  date.textContent = dateFormat.format(new Date(release.publishedAt));
  heading.append(version, ' ', date);
  entry.append(heading);

  const notes = release.notes?.[language];
  if (notes?.length) {
    const list = document.createElement('ul');
    for (const note of notes) {
      const line = document.createElement('li');
      line.textContent = note;
      list.append(line);
    }
    entry.append(list);
  } else {
    const empty = document.createElement('p');
    empty.textContent = noNotes;
    entry.append(empty);
  }
  return entry;
}

export function showReleaseHistory(section, names, snapshot, language, dateFormat) {
  const select = section.querySelector('#release-repository');
  const message = section.querySelector('#release-history-message');
  const entries = section.querySelector('#release-entries');
  const labels = section.dataset;
  select.replaceChildren(...names.map(([id, name]) => new Option(name, id)));

  function show(id) {
    const current = snapshot.apps[id];
    if (!current) return;
    select.value = id;
    const history = snapshot.history?.[id];
    const releases = history?.length ? history : current.version ? [current] : [];
    entries.replaceChildren(...releases.map((release, i) =>
      renderRelease(release, language, dateFormat, labels.historyNoNotes, i === 0)));
    message.textContent = current.status === 'unavailable' ? labels.historyUnavailable
      : releases.length ? '' : labels.historyUnreleased;
  }

  select.addEventListener('change', () => show(select.value));
  section.querySelector('#release-repository-choice').hidden = false;
  show('website');
  return show;
}
