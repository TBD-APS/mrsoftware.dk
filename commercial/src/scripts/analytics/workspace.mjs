import { apiJson } from '../api.mjs';
import { answerQuestion, metric, periodDays, periodLabel, reportLink, subjectLabel } from './search-report.mjs';

const element = id => document.getElementById('analytics-' + id);
const select = element('period'), question = element('question'), answer = element('answer');
const speak = element('speak'), speech = window.speechSynthesis;
const microphone = element('dictation');
let dataset = [], rows = [], sessionScope = '', sequence = 0, stopVoice, voiceVersion = 0;
let lastSpoken = '', utterance;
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
async function load() {
  const attempt = ++sequence;
  dataset = []; rows = []; resetInteraction(); element('report').hidden = true; element('period-picker').hidden = true;
  element('retry').hidden = true; element('status').textContent = 'Henter den gemte måling …';
  try {
    const report = await apiJson('/api/backoffice/seo/reports');
    if (attempt !== sequence) return;
    dataset = report.rows; sessionScope = report.sessionScope;
    const periods = new Map(dataset.map(row => [periodKey(row), row]));
    select.replaceChildren(...Array.from(periods, ([value, row]) => new Option(periodLabel(row), value)));
    element('period-picker').hidden = periods.size < 2; render();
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
element('retry').addEventListener('click', load);
window.addEventListener('pagehide', () => { ++sequence; dataset = []; rows = []; resetInteraction(); element('report').hidden = true; });
window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
void load();
