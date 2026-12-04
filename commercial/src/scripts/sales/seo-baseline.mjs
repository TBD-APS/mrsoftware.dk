export const maxExportBytes = 512 * 1024;
const invalid = () => new Error('Vælg en CSV fra Search Console med de engelske kolonner Top pages, Clicks og Impressions.');

function csvRows(input) {
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  const pushCell = () => { row.push(cell); cell = ''; closed = false; };
  const pushRow = () => { pushCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === ',') pushCell();
    else if (char === '\r' || char === '\n') { pushRow(); if (char === '\r' && input[i + 1] === '\n') i++; }
    else if (char === '"' && !cell && !closed) quoted = true;
    else if (char === '"' || closed) throw invalid();
    else cell += char;
  }
  if (quoted) throw invalid();
  pushRow();
  return rows;
}

export function readSearchConsolePages(input, tracked) {
  if (typeof input !== 'string' || input.length > maxExportBytes) throw invalid();
  const [header = [], ...rows] = csvRows(input.replace(/^\uFEFF/, ''));
  const keys = header.map(cell => cell.trim().toLowerCase());
  const fields = ['top pages', 'clicks', 'impressions'];
  if (fields.some(field => keys.filter(key => key === field).length !== 1)) throw invalid();
  const [page, clicks, impressions] = fields.map(field => keys.indexOf(field));
  const results = new Map(), wanted = new Set(tracked);
  const number = s => /^\d+$/.test(s) && Number.isSafeInteger(Number(s));
  for (const row of rows) {
    if (row.length !== header.length) throw invalid();
    const url = row[page].trim();
    if (!wanted.has(url)) continue;
    const c = row[clicks].trim(), i = row[impressions].trim();
    if (results.has(url) || !number(c) || !number(i) || Number(c) > Number(i)) throw invalid();
    results.set(url, { clicks: Number(c), impressions: Number(i) });
  }
  return results;
}
