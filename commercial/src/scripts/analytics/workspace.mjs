import { apiJson } from '../api.mjs';
import { answerQuestion, metric, periodDays, periodLabel, reportLink, subjectLabel } from './search-report.mjs';
import { activityReach, clickRate, pageTrend, publicationLabels, publicationsByPage, trendPages } from './page-trend.mjs';

const element = id => document.getElementById('analytics-' + id);
const select = element('period'), question = element('question'), answer = element('answer');
const speak = element('speak'), speech = window.speechSynthesis;
const microphone = element('dictation');
let dataset = [], rows = [], sessionScope = '', sequence = 0, stopVoice, voiceVersion = 0;
let lastSpoken = '', utterance;
// The CMS publications by page address: undefined while they are fetched, null when they could not be.
// `reach` is the day the CMS activity was cut off at, when it was.
let publications, reach = null;
const trend = element('trend'), trendPage = element('trend-page'), entryPages = JSON.parse(trend.dataset.entryPages);
const day = new Intl.DateTimeFormat('da-DK', { dateStyle: 'long', timeZone: 'UTC' });
function textElement(tag, value) { const result = document.createElement(tag); result.textContent = value; return result; }
const periodKey = row => row.start + '/' + row.end;
function endSpeech() {
  if (utterance && speech) speech.cancel();
  utterance = null; speak.textContent = 'Læs svaret op';
}
function resetInteraction() {
  ++voiceVersion; stopVoice?.(); stopVoice = undefined; microphone.open = false;
  endSpeech(); question.value = ''; lastSpoken = ''; answer.hidden = true; answer.textContent = ''; speak.hidden = true;
  element('speech-info').textContent = '';
}
function fillTable(id, records) {
  const body = element(id);
  body.replaceChildren(...records.map(row => {
    const tr = document.createElement('tr');
    const name = textElement('td', subjectLabel(row));
    if (row.note) name.title = row.note;
    tr.append(name, textElement('td', metric(row.clicks)), textElement('td', metric(row.impressions)));
    return tr;
  }));
  if (!records.length) {
    const tr = document.createElement('tr'), cell = textElement('td', 'Ingen rækker i målingen');
    cell.colSpan = 3; tr.append(cell); body.append(tr);
  }
}
function render() {
  resetInteraction(); rows = dataset.filter(row => periodKey(row) === select.value);
  element('report').hidden = !rows.length;
  if (!rows.length) { element('status').textContent = 'Der er endnu ingen gemte Search Console-tal.'; return; }
  const first = rows[0], domain = rows.find(row => row.scope === 'domain');
  element('status').textContent = `${periodLabel(first)} · ${periodDays(first)} dage med i målingen`;
  const totals = element('summary'); totals.replaceChildren(); totals.hidden = !domain;
  if (domain) for (const [label, value, suffix] of [['Klik på hele domænet', domain.clicks, ''], ['Visninger', domain.impressions, ''], ['Klikrate', domain.ctr, ' %'], ['Gns. placering', domain.position, '']]) {
    const dl = document.createElement('dl'); dl.append(textElement('dt', label), textElement('dd', metric(value) + (value == null ? '' : suffix))); totals.append(dl);
  }
  const ranked = (a,b) => (b.impressions ?? -1) - (a.impressions ?? -1);
  fillTable('pages', rows.filter(row => row.scope === 'page').sort(ranked));
  fillTable('queries', rows.filter(row => row.scope === 'query').sort(ranked));
  element('source').href = reportLink(domain ?? first);
}
// Every stored period of the chosen page, with the days its text changed on the site.
function renderTrend() {
  const subject = trendPage.value;
  const { items, sameLength, overlapping } = pageTrend(dataset, subject, publications?.get(subject));
  const periods = items.filter(item => item.kind === 'period').length;
  element('trend-rows').replaceChildren(...items.map(item => {
    const tr = document.createElement('tr');
    if (item.kind === 'period') {
      const { row } = item, rate = clickRate(row);
      tr.append(textElement('td', periodLabel(row)), textElement('td', metric(row.clicks)), textElement('td', metric(row.impressions)),
        textElement('td', metric(rate) + (rate == null ? '' : ' %')), textElement('td', metric(row.position)));
    } else {
      const cell = textElement('td', `${publicationLabels[item.action]} ${day.format(new Date(item.day + 'T00:00:00Z'))}`
        + (item.during ? ' · midt i perioden nedenfor, som derfor dækker teksten både før og efter' : ''));
      cell.colSpan = 5; tr.className = 'analytics-publication'; tr.append(cell);
    }
    return tr;
  }));
  // The activity was cut off after the first stored period began, so an older publication may be missing.
  const first = items.find(item => item.kind === 'period')?.row.start;
  const cut = reach && first && reach > first ? reach : null;
  const known = Object.values(entryPages).some(pages => pages.includes(subject));
  element('trend-note').textContent = [
    periods < 2 ? 'Der er kun gemt én periode for siden. Gem en periode mere for at se en udvikling.' : '',
    sameLength ? '' : 'Perioderne er ikke lige lange, så tallene kan ikke sammenlignes direkte.',
    overlapping ? 'Nogle af perioderne overlapper, så de samme dage tæller med i flere rækker.' : '',
    !known ? 'Siden redigeres ikke i CMS’et, så der er ingen udgivelsesdage at vise.'
      : publications === undefined ? 'Henter udgivelsesdage fra CMS’et …'
        : publications === null ? 'Udgivelsesdagene kunne ikke hentes fra CMS’et. Tabellen viser kun målingerne.'
          : (cut ? `CMS’ets aktivitet rækker kun tilbage til ${day.format(new Date(cut + 'T00:00:00Z'))}, så ældre udgivelser af siden mangler måske. `
            : items.length === periods ? 'CMS’et har ingen udgivelser for denne side efter starten på den første gemte periode. ' : '')
            + 'Udgivelsesdagene kommer fra CMS’ets aktivitet, som rækker de 50 nyeste handlinger tilbage for hver del. En udgivelse gælder sidens tekst på alle sprog.',
  ].filter(Boolean).join(' ');
}
function fillTrend() {
  const pages = trendPages(dataset), selected = trendPage.value;
  trendPage.replaceChildren(...pages.map(({ subject, label }) => new Option(label, subject)));
  if (pages.some(page => page.subject === selected)) trendPage.value = selected;
  trend.hidden = !pages.length;
  if (pages.length) renderTrend();
}
async function loadPublications(attempt) {
  let found = null, since = null;
  try {
    const activity = await apiJson('/api/cms/v1/activity', { method: 'POST', body: {} });
    found = publicationsByPage(activity.events, entryPages); since = activityReach(activity);
  } catch {}
  if (attempt !== sequence) return;
  publications = found; reach = since;
  if (!trend.hidden) renderTrend();
}
async function load() {
  const attempt = ++sequence;
  dataset = []; rows = []; publications = undefined; reach = null; resetInteraction(); element('report').hidden = true; element('period-picker').hidden = true;
  element('retry').hidden = true; element('status').textContent = 'Henter den gemte måling …';
  try {
    const report = await apiJson('/api/backoffice/seo/reports');
    if (attempt !== sequence) return;
    dataset = report.rows; sessionScope = report.sessionScope;
    const periods = new Map(dataset.map(row => [periodKey(row), row]));
    select.replaceChildren(...Array.from(periods, ([value, row]) => new Option(periodLabel(row), value)));
    element('period-picker').hidden = periods.size < 2; render(); fillTrend();
    if (!trend.hidden) void loadPublications(attempt);
  } catch {
    if (attempt !== sequence) return;
    element('status').textContent = 'Målingen kunne ikke hentes. Kontrollér dit Backoffice-login, og prøv igen.';
    element('retry').hidden = false;
  }
}
function ask() {
  const text = question.value.trim();
  if (!text || !rows.length) return;
  endSpeech(); lastSpoken = answerQuestion(text, rows, dataset);
  answer.replaceChildren(textElement('p', lastSpoken), textElement('small', periodLabel(rows[0]) + ' · Google Search Console'));
  answer.hidden = false; speak.hidden = !speech; element('speech-info').textContent = '';
}
element('ask').addEventListener('submit', event => { event.preventDefault(); ask(); });
for (const suggestion of document.querySelectorAll('.analytics-examples button')) {
  suggestion.addEventListener('click', () => { question.value = suggestion.textContent; ask(); });
}
speak.addEventListener('click', () => {
  if (utterance) { endSpeech(); return; }
  const voice = speech.getVoices().find(v => v.localService && /^da(?:-|$)/i.test(v.lang));
  if (!voice) { element('speech-info').textContent = 'Installér en dansk stemme på enheden for at få svaret læst op.'; return; }
  const current = new SpeechSynthesisUtterance(lastSpoken); utterance = current;
  current.lang = 'da-DK'; current.voice = voice; speak.textContent = 'Stop oplæsning';
  current.onend = current.onerror = () => { if (utterance === current) { utterance = null; speak.textContent = 'Læs svaret op'; } };
  speech.speak(current);
});
speech?.getVoices();
microphone.addEventListener('toggle', async () => {
  const attempt = ++voiceVersion;
  if (!microphone.open) { stopVoice?.(); stopVoice = undefined; return; }
  microphone.querySelector('[data-start-voice]').disabled = true;
  try {
    const { mountAnalyticsVoice } = await import('./voice.mjs');
    if (attempt !== voiceVersion || !microphone.open) return;
    microphone.querySelector('[data-start-voice]').disabled = false;
    stopVoice = mountAnalyticsVoice({ container: microphone, scope: sessionScope + ':' + select.value, onText: text => {
      question.value = [question.value.trim(), text].filter(Boolean).join(' ').slice(0, 500); question.focus();
    } });
  } catch { microphone.querySelector('[data-voice-message]').textContent = 'Mikrofonen kunne ikke startes. Du kan skrive dit spørgsmål.'; }
});
select.addEventListener('change', render);
trendPage.addEventListener('change', renderTrend);
element('retry').addEventListener('click', load);
// The import form on the page saves a period; show it here at once.
document.addEventListener('seo:period-saved', () => void load());
window.addEventListener('pagehide', () => { ++sequence; dataset = []; rows = []; publications = undefined; reach = null; resetInteraction(); element('report').hidden = true; });
window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
void load();
