import { maxExportBytes, readSearchConsolePages } from './seo-baseline.mjs';

const file = document.querySelector('#seo-pages');
const date = document.querySelector('#seo-period');
const status = document.querySelector('#seo-status');
const rows = [...document.querySelectorAll('[data-seo-url]')];
const count = new Intl.NumberFormat('da-DK');
let sequence = 0;

document.querySelector('#seo-import').addEventListener('submit', async event => {
  event.preventDefault();
  const attempt = ++sequence;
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
    const results = readSearchConsolePages(await source.text(), rows.map(row => row.dataset.seoUrl));
    if (attempt !== sequence) return;
    for (const row of rows) {
      const match = results.get(row.dataset.seoUrl);
      for (const cell of row.querySelectorAll('[data-seo-metric]')) {
        cell.textContent = match ? count.format(match[cell.dataset.seoMetric]) : 'Ikke i eksporten';
      }
    }
    const label = new Intl.DateTimeFormat('da-DK', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(end + 'T00:00:00Z'));
    status.textContent = results.size ? `${results.size} af ${rows.length} sider i filen · 28 dage til og med ${label}.` : 'Ingen af de prioriterede danske sider var med i eksporten.';
  } catch (error) {
    if (attempt === sequence) status.textContent = error.message;
  }
});
