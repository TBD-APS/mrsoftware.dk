import { incidentProducts, isPublicIncident } from './status-incidents-data.js';

const chipClass = { investigating: 'chip-idle', fixing: 'chip-wait', resolved: 'chip-done' };

function incidentItem(incident, labels, language, dateFormat) {
  const item = document.createElement('li');
  const summary = document.createElement('div');
  summary.className = 'incident-summary';
  const product = document.createElement('strong');
  product.textContent = incidentProducts[incident.product];
  const status = document.createElement('span');
  status.className = 'chip ' + chipClass[incident.status];
  status.textContent = labels[incident.status];
  summary.append(product, status);

  const impact = document.createElement('p');
  impact.textContent = incident.impact[language];
  item.append(summary, impact);

  if (incident.workaround) {
    const workaround = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = labels.workaround + ': ';
    workaround.append(label, incident.workaround[language]);
    item.append(workaround);
  }

  const updated = document.createElement('p');
  updated.className = 'incident-updated';
  const time = document.createElement('time');
  time.dateTime = incident.updatedAt;
  time.textContent = dateFormat.format(new Date(incident.updatedAt));
  updated.append(labels.updated + ': ', time);
  item.append(updated);
  return item;
}

async function showIncidents(section) {
  const message = section.querySelector('.incident-message');
  const unavailable = message.textContent;
  message.textContent = section.dataset.incidentLoading;

  try {
    const response = await fetch('/data/public-incidents.json', {
      cache: 'no-cache', redirect: 'error', signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw Error('Incident status unavailable');
    const incidents = await response.json();
    if (!Array.isArray(incidents) || !incidents.every(isPublicIncident)) throw Error('Invalid incident list');
    if (!incidents.length) {
      message.textContent = section.dataset.incidentEmpty;
      return;
    }

    const language = document.documentElement.lang;
    const dateFormat = new Intl.DateTimeFormat(language === 'da' ? 'da-DK' : 'en-GB', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      timeZone: 'UTC', timeZoneName: 'short',
    });
    const labels = {
      investigating: section.dataset.incidentInvestigating,
      fixing: section.dataset.incidentFixing,
      resolved: section.dataset.incidentResolved,
      updated: section.dataset.incidentUpdated,
      workaround: section.dataset.incidentWorkaround,
    };
    const active = section.querySelector(':scope > ul');
    const history = section.querySelector('#resolved-incidents');
    const resolved = history.querySelector('ul');
    for (const incident of incidents) {
      const list = incident.status === 'resolved' ? resolved : active;
      list.append(incidentItem(incident, labels, language, dateFormat));
    }
    active.hidden = !active.childElementCount;
    history.hidden = !resolved.childElementCount;
    message.hidden = !active.hidden;
    message.textContent = active.hidden ? section.dataset.incidentNoActive : '';
  } catch {
    message.textContent = unavailable;
  }
}

showIncidents(document.querySelector('#known-issues'));
