import { products } from './scenarios.mjs';
import { sources } from './sources.mjs';
import { retrieve } from './retrieve.mjs';

const $ = id => document.getElementById(id);
const byProduct = Object.keys(sources);
const maxDocs = 8, maxChars = 160_000, maxPages = 40, maxBytes = 10_000_000;
const nodes = ['app-list', 'workspace-name', 'question', 'answer', 'documents', 'clear', 'file', 'file-status', 'file-form'].map($);
const [list, workspace, question, answer, docs, clear, file, status, fileForm] = nodes;
const indexButton = fileForm.querySelector('button');
const requested = new URLSearchParams(location.search).get('app');
let app = byProduct.includes(requested) ? requested : 'workslip';
let importing = false;
const key = product => 'mrsoftware-offline-library:v1:' + product;
const buttons = new Map();

function validDoc(doc) {
  return !!doc && typeof doc.id === 'string' && typeof doc.name === 'string' && doc.name.length <= 160 &&
    Array.isArray(doc.pages) && doc.pages.length <= maxPages &&
    doc.pages.every(page => typeof page === 'string' && page.length <= maxChars);
}
function stored(product) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(product)) || '[]');
    return Array.isArray(raw) ? raw.slice(0, maxDocs).filter(validDoc) : [];
  } catch { return []; }
}
function write(product, next) {
  if (next.length) localStorage.setItem(key(product), JSON.stringify(next));
  else localStorage.removeItem(key(product));
}
function button(label, fn) {
  const node = document.createElement('button');
  node.type = 'button'; node.className = 'secondary'; node.textContent = label;
  node.addEventListener('click', fn); return node;
}
function render() {
  workspace.textContent = products[app].name;
  question.placeholder = sources[app].question;
  for (const [id, control] of buttons) control.setAttribute('aria-pressed', String(id === app));
  docs.replaceChildren();
  const indexed = stored(app);
  clear.hidden = indexed.length === 0;
  for (const doc of [...sources[app].documents, ...indexed]) {
    const item = document.createElement('li');
    item.textContent = doc.name + ' · ' + doc.pages.length + (doc.pages.length === 1 ? ' page' : ' pages');
    if (doc.id !== 'seed') {
      const remove = button('Remove', () => {
        try {
          write(app, stored(app).filter(other => other.id !== doc.id));
          render(); answer.replaceChildren(); status.textContent = 'Removed ' + doc.name + '.';
        } catch { status.textContent = 'The browser did not allow changes to local storage.'; }
      });
      remove.setAttribute('aria-label', 'Remove ' + doc.name);
      item.append(remove);
    }
    docs.append(item);
  }
}
function choose(next) {
  if (next === app) return;
  app = next;
  const url = new URL(location.href);
  url.searchParams.set('app', next);
  history.replaceState(null, '', url);
  question.value = ''; answer.replaceChildren(); status.textContent = ''; file.value = '';
  render();
}
for (const id of byProduct) {
  const article = document.createElement('article');
  const title = document.createElement('h3');
  title.textContent = products[id].name;
  const start = document.createElement('a');
  start.href = products[id].route;
  start.textContent = 'Try ' + products[id].name + ' workflow';
  const select = button('Ask ' + products[id].name + ' documents', () => choose(id));
  buttons.set(id, select);
  article.append(title, start, select); list.append(article);
}

function showAnswer() {
  const result = retrieve(question.value.trim(), [...sources[app].documents, ...stored(app)]);
  answer.replaceChildren();
  if (!result) {
    answer.textContent = 'No matching passage. Try more specific words or add a relevant document.';
    return;
  }
  const quote = document.createElement('blockquote');
  quote.textContent = result.quote;
  const cite = document.createElement('p');
  cite.textContent = result.name + ' · page ' + result.page;
  answer.append(quote, cite);
}
$('question-form').addEventListener('submit', event => { event.preventDefault(); showAnswer(); });
$('example').addEventListener('click', () => { question.value = sources[app].question; showAnswer(); });
clear.addEventListener('click', () => {
  try {
    write(app, []); render(); answer.replaceChildren(); status.textContent = 'Removed all imported documents for ' + products[app].name + '.';
  } catch { status.textContent = 'The browser did not allow changes to local storage.'; }
});

async function pdfPages(bytes) {
  // Parsing occurs in an isolated worker with no network except this loopback origin.
  const worker = new Worker('/offline/parse-pdf.mjs', { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('PDF extraction timed out.')), 20_000);
      const finish = (fn, value) => { clearTimeout(timer); fn(value); };
      worker.onmessage = ({ data }) => data.pages ? finish(resolve, data.pages) : finish(reject, new Error(data.error));
      worker.onerror = () => finish(reject, new Error('The local PDF parser could not start.'));
      worker.postMessage({ bytes, maxPages, maxChars }, [bytes]);
    });
  } finally { worker.terminate(); }
}
fileForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (importing) return;
  const product = app, pdf = file.files[0];
  if (!pdf || pdf.size <= 0 || pdf.size > maxBytes || !/\.pdf$/i.test(pdf.name)) { status.textContent = 'Choose a PDF no larger than 10 MB.'; return; }
  importing = true; indexButton.disabled = true; status.textContent = 'Reading PDF on this device…';
  try {
    const bytes = await pdf.arrayBuffer();
    const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
    const pages = await pdfPages(bytes);
    // Re-read after the asynchronous parse, so removals made in the UI survive.
    const all = stored(product);
    if (all.some(doc => doc.id === id)) { if (app === product) status.textContent = 'That PDF is already indexed.'; return; }
    if (all.length >= maxDocs || all.reduce((n, doc) => n + doc.pages.join('').length, 0) + pages.join('').length > maxChars) {
      throw new Error('This app’s local library is full. Remove one of its existing PDFs first.');
    }
    write(product, [...all, { id, name: pdf.name.slice(0, 160), pages }]);
    if (app === product) { file.value = ''; render(); status.textContent = 'Indexed ' + pdf.name + ' on this device.'; }
  } catch (error) {
    if (app === product) status.textContent = error?.name === 'QuotaExceededError' ? 'The browser has no available local storage.' : (error?.message || 'Could not index this PDF.');
  } finally { importing = false; indexButton.disabled = false; }
});
render();
