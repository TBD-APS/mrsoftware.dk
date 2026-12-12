(function () {
  const byId = id => document.getElementById(id);
  const day = 24 * 60 * 60 * 1000;
  const appNames = { 'the-room': 'The Room', workslip: 'Workslip' };
  const severityNames = { warning: 'Advarsel', error: 'Fejl', critical: 'Kritisk' };
  const formatDate = new Intl.DateTimeFormat('da-DK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Copenhagen' });
  const formatNumber = new Intl.NumberFormat('da-DK');
  const sourceTime = time => time ? `Datakilde fra ${formatDate.format(new Date(time))} (dansk tid).` : 'Datakildens tidspunkt er ukendt.';
  const reasons = {
    missing: 'Der mangler en godkendt opgørelse, som kan læses af dashboardet.',
    denied: 'Adgangen til kildeopgørelsen blev afvist.',
    stale: 'Kildeopgørelsen er for gammel til at vise et aktuelt tal.',
    incomplete: 'Kildeopgørelsens dækning er ufuldstændig eller ukendt.',
  };

  function showCount(id, count) {
    const element = byId(`${id}-count`);
    element.toggleAttribute('data-unverified', count === null);
    element.textContent = count === null ? 'Ikke verificeret' : formatNumber.format(count);
  }

  function renderLinear(source, synthetic) {
    const verified = source.state === 'verified';
    const scope = source.scope ? 'Opgørelsen dækker Workslip-arbejdsområdet i Linear.' : 'Dækning ukendt.';
    showCount('linear', verified ? source.issues.length : null);
    byId('linear-time').textContent = sourceTime(source.capturedAt);
    byId('linear-coverage').textContent = `${scope} ${verified ? 'Én pr. bekræftet, åben sag.' : reasons[source.state]}`;
    // Issue links are only shown with a verified count, so the list never contradicts it.
    const issues = verified ? source.issues : [];
    const list = byId('linear-issues');
    list.replaceChildren();
    for (const id of issues) {
      const item = document.createElement('li');
      const label = document.createElement(synthetic ? 'span' : 'a');
      label.textContent = id;
      if (!synthetic) {
        label.className = 'source-link';
        label.href = `https://linear.app/workslip/issue/${id}`;
        label.target = '_blank';
        label.rel = 'noopener noreferrer';
      }
      item.append(label);
      list.append(item);
    }
    byId('linear-details').hidden = !issues.length;
  }

  function renderAzure(source) {
    const app = byId('error-app').value;
    const severity = byId('error-severity').value;
    const windowStart = Date.parse(source.capturedAt) - Number(byId('error-window').value) * day;
    const apps = app === 'all' ? Object.keys(appNames) : [app];
    const covered = apps.every(name => source.apps.includes(name)) && Date.parse(source.coveredFrom) <= windowStart;
    const state = source.state === 'verified' && !covered ? 'incomplete' : source.state;
    const verified = state === 'verified';
    const matches = dimension => apps.includes(dimension.app) && (severity === 'all' || dimension.severity === severity);
    const patterns = verified ? source.patterns.filter(pattern => Date.parse(pattern.firstSeenAt) >= windowStart
      && pattern.dimensions.some(matches)) : [];
    showCount('azure', verified ? patterns.length : null);
    byId('azure-time').textContent = sourceTime(source.capturedAt);
    const coverage = source.apps.length ? `Opgørelsen dækker ${source.apps.map(name => appNames[name]).join(' og ')}.` : 'Dækning ukendt.';
    byId('azure-coverage').textContent = `${coverage} ${verified ? `Perioden starter ${formatDate.format(windowStart)}.` : reasons[state]}`;
    const list = byId('azure-patterns');
    list.replaceChildren();
    for (const pattern of patterns) {
      const item = document.createElement('li');
      const label = document.createElement('strong');
      label.textContent = `Mønster ${pattern.id}`;
      const detail = document.createElement('span');
      detail.textContent = pattern.dimensions.filter(matches).map(({ app, severity }) => `${appNames[app]} · ${severityNames[severity]}`).join(', ');
      const time = document.createElement('time');
      time.dateTime = pattern.firstSeenAt;
      time.textContent = `Først set ${formatDate.format(new Date(pattern.firstSeenAt))}`;
      item.append(label, detail, time);
      list.append(item);
    }
    list.hidden = !patterns.length;
  }

  async function load() {
    let data;
    try {
      const response = await fetch('errors.json');
      if (!response.ok) return;
      data = await response.json();
    } catch { return; } // Keep the unverified state if the snapshot cannot be read.
    byId('test-notice').hidden = !data.synthetic;
    renderLinear(data.linear, data.synthetic);
    renderAzure(data.azure);
    for (const id of ['error-window', 'error-app', 'error-severity']) {
      byId(id).addEventListener('change', () => renderAzure(data.azure));
    }
  }

  load();
})();
