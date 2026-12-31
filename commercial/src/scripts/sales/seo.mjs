import { apiJson } from '../api.mjs';
import { maxExportBytes, readSearchConsolePages } from './seo-baseline.mjs';

const file = document.querySelector('#seo-pages');
const date = document.querySelector('#seo-period');
const status = document.querySelector('#seo-status');
const rows = [...document.querySelectorAll('[data-seo-url]')];
const count = new Intl.NumberFormat('da-DK');
// The build's asset scan reads a quote after the word import as a module path, so the form is reached through its field.
const form = file.form, save = document.querySelector('#seo-save');
// The site's own page addresses. A saved period holds those of them the export
// has, at most the 100 the server takes, most shown first.
const known = JSON.parse(form.dataset.seoKnown), maxSavedPages = 100;
const dayLabel = end => new Intl.DateTimeFormat('da-DK', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(end + 'T00:00:00Z'));
let sequence = 0, pending = null;

save.addEventListener('click', async () => {
  if (!pending) return;
  const attempt = sequence, { end, rows } = pending;
  save.disabled = true;
  status.textContent = 'Gemmer perioden…';
  try {
    const saved = await apiJson('/api/backoffice/seo/reports', { method: 'POST', body: { end, rows } });
    // The period is stored even when another file was loaded meanwhile, so Analytics Space always reads it.
    document.dispatchEvent(new CustomEvent('seo:period-saved'));
    if (attempt !== sequence) return;
    pending = null; save.hidden = true;
    status.textContent = `Gemt: ${saved.saved} ${saved.saved === 1 ? 'side' : 'sider'} for 28 dage til og med ${dayLabel(saved.end)}. Perioden står nu under Analytics Space.`;
  } catch (error) {
    if (attempt !== sequence) return;
    status.textContent = error.status === 400 ? 'Perioden blev ikke gemt. Slutdatoen skal være en afsluttet dag, og filen skal være en Pages.csv fra Search Console.'
      : error.status === 401 || error.status === 403 ? 'Perioden blev ikke gemt. Log ind igen, og prøv en gang til.'
        : 'Perioden blev ikke gemt. Prøv igen.';
  } finally { save.disabled = false; }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const attempt = ++sequence;
  pending = null; save.hidden = true;
  const source = file.files[0], end = date.value;
  for (const row of rows) {
    for (const cell of row.querySelectorAll('[data-seo-metric]')) cell.textContent = 'Ikke målt';
  }
  if (!source || !end || !source.size || source.size > maxExportBytes) {
    status.textContent = 'Vælg en slutdato og en CSV på højst 512 KB.';
    return;
  }
  status.textContent = 'Læser filen…';
  try {
    const tracked = rows.map(row => row.dataset.seoUrl);
    const all = readSearchConsolePages(await source.text(), [...new Set([...tracked, ...known])]);
    if (attempt !== sequence) return;
    const results = new Map(tracked.filter(url => all.has(url)).map(url => [url, all.get(url)]));
    const found = known.filter(url => all.has(url)).map(url => ({ url, ...all.get(url) }))
      .sort((a, b) => b.impressions - a.impressions).slice(0, maxSavedPages);
    if (found.length) { pending = { end, rows: found }; save.hidden = false; }
    for (const row of rows) {
      const match = results.get(row.dataset.seoUrl);
      for (const cell of row.querySelectorAll('[data-seo-metric]')) {
        cell.textContent = match ? count.format(match[cell.dataset.seoMetric]) : 'Ikke i eksporten';
      }
    }
    const label = dayLabel(end);
    status.textContent = (results.size ? `${results.size} af ${rows.length} sider i filen · 28 dage til og med ${label}.` : 'Ingen af de prioriterede danske sider var med i eksporten.')
      + (found.length ? ` Gem perioden for at beholde tallene for ${found.length} ${found.length === 1 ? 'side' : 'sider'} på webstedet.` : '');
  } catch (error) {
    if (attempt === sequence) status.textContent = error.message;
  }
});
