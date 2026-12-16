import { checkDelivery, projection, portfolio, offset } from './delivery-model.js';

const byId = id => document.getElementById(id);
const notice = byId('notice');
const report = byId('report');
// frameElement is null in a standalone tab or a cross-origin frame.
const host = window.frameElement?.id === 'development-frame' ? window.parent : window;
const day = (date, year = false) => new Date(date).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}),
});
const estimate = value => /^\d{4}-/.test(value) ? day(value, true) : value;
const rate = n => n.toFixed(2).replace(/\.00$/, '');
const extra = n => n > 0 && n < 0.05 ? '<0.1' : n > 0 ? '+' + n.toFixed(1) : '0';
const signed = n => (n > 0 ? '+' : '') + rate(n);
const name = key => key === '@shared' ? 'Shared work' : key === '@unmapped' ? 'Unmatched work' : key;
const destinations = {
  pulls: 'https://github.com/pulls?q=org%3ATBD-APS+is%3Apr+is%3Aopen',
  repo: 'https://github.com/TBD-APS/',
  team: 'https://linear.app/workslip/team/SAS/active',
  document: 'https://app.notion.com/p/',
};
let data, links, state;

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
const block = (cls, ...nodes) => el('div', cls, ...nodes);
const small = text => el('span', 'caption', text);
function external(text, destination, segment = '') {
  if (!Object.hasOwn(destinations, destination)) throw new Error('Unknown report destination');
  const link = el('a', 'external', text, ' ↗');
  // A file can supply a validated path segment, never an address or origin.
  link.href = destinations[destination] + encodeURIComponent(segment);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function address(changes) {
  const params = new URLSearchParams({ ...state, ...changes });
  if (!params.get('repo')) params.delete('repo');
  const url = new URL(host.location.href);
  url.hash = params.toString();
  return url.href;
}
function route(label, changes, cls = '') {
  const link = el('a', cls, label);
  link.href = address(changes);
  if (host !== window) link.target = '_parent';
  return link;
}
function choices(title, key, values) {
  const nav = el('nav', 'segments');
  nav.setAttribute('aria-label', title);
  for (const [value, label] of values) {
    const link = route(label, { [key]: value });
    if (state[key] === value) link.setAttribute('aria-current', 'true');
    nav.append(link);
  }
  return nav;
}

function svgElement(tag, attrs, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
}

function plot(row, start, end, mini = false) {
  const { open, left } = row;
  const compact = !mini && innerWidth < 610;
  const w = mini ? 110 : compact ? 300 : 580;
  const h = mini ? 30 : compact ? 165 : 185;
  const top = mini ? 2 : 12;
  const bottom = h - (mini ? 2 : 27);
  const x0 = mini ? 1 : Math.max(32, String(Math.max(...open)).length * 9 + 6);
  const max = Math.max(...open, 1);
  const unit = Math.pow(10, Math.max(0, Math.floor(Math.log10(max)) - 1));
  const step = Math.ceil(max / (unit * 4)) * unit;
  const ceiling = mini ? max : step * 4;
  const x = i => x0 + (w - x0 - 4) * i / (open.length - 1);
  const y = n => bottom - (bottom - top) * n / ceiling;
  const svg = svgElement('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img',
    'aria-label': 'Open issues from ' + open[0] + ' to ' + open.at(-1) + '. Still open from the start: ' + left.at(-1) });
  if (!mini) {
    for (let n = 0; n <= ceiling; n += step) {
      svg.append(svgElement('line', { x1: x0, x2: x(open.length - 1), y1: y(n), y2: y(n), class: 'gridline' }),
        svgElement('text', { x: x0 - 7, y: y(n) + 4, 'text-anchor': 'end' }, String(n)));
    }
    const mid = Math.floor(open.length / 2);
    const labels = [[0, 'Opening', 'start'], [mid, day(offset(start, mid - 1)), 'middle'], [open.length - 1, day(end), 'end']];
    for (const [i, label, anchor] of labels) {
      svg.append(svgElement('text', { x: x(i), y: h - 4, 'text-anchor': anchor }, label));
    }
  }
  for (const [series, cls] of [[open, 'all-line'], [left, 'original-line']]) {
    const points = series.map((n, i) => x(i) + ',' + y(n)).join(' ');
    if (series === open) svg.append(svgElement('polygon', { points: x0 + ',' + bottom + ' ' + points + ' ' + x(series.length - 1) + ',' + bottom, class: 'area' }));
    svg.append(svgElement('polyline', { points, class: cls }));
    if (!mini) series.forEach((v, i) => {
      const dot = svgElement('circle', { cx: x(i), cy: y(v), r: i === series.length - 1 ? 4 : 2, class: cls });
      dot.append(svgElement('title', {}, (i ? day(offset(start, i - 1)) : 'Opening') + ' · ' + v));
      svg.append(dot);
    });
  }
  return svg;
}

function history(row, period, start) {
  const chart = block('panel', block('lineup', el('h2', '', 'Burndown'), small(day(start) + ' – ' + day(period.date, true))));
  chart.id = 'burndown';
  const legend = block('legend', el('span', 'key', 'All open · ' + row.open.at(-1)), el('span', 'key original', 'Original work left · ' + row.left.at(-1)));
  const exits = block('exits', 'Of ' + row.open[0] + ' at the start, ' + row.done + ' completed, ' + row.canceled + ' canceled and ' + row.removed + ' left scope. ',
    (row.open.at(-1) - row.left.at(-1)) + ' open issues joined since.');
  const table = el('table', 'daily-counts');
  table.append(el('tr', '', ...['As of', 'All open', 'Original left'].map(s => el('th', '', s))));
  row.open.forEach((v, i) => {
    const cells = [i ? day(offset(start, i - 1)) : 'Opening', v, row.left[i]];
    table.append(el('tr', '', ...cells.map((s, j) => el('td', '', small(['As of', 'All open', 'Original left'][j]), s))));
  });
  chart.append(legend, plot(row, start, period.date), exits, el('details', '', el('summary', '', 'Daily counts'), table));
  return chart;
}

function capacity(p, date) {
  const gap = el('strong', '', extra(p.gap));
  gap.id = 'capacity-gap';
  gap.setAttribute('aria-live', 'polite');
  const meter = el('meter');
  meter.min = 0;
  meter.max = Math.max(p.target, p.pace, 1);
  meter.value = p.pace;
  meter.setAttribute('aria-label', 'Current weekly completions');
  const forecasts = block('estimates');
  for (const [label, value] of [['Fixed scope', p.fixed], ['14-day pace', p.recent], ['With intake', p.net]]) {
    forecasts.append(block('', small(label), el('b', '', estimate(value))));
  }
  return block('panel plan', block('lineup', el('h2', '', 'Capacity'), small('By ' + day(offset(date, +state.days), true))),
    choices('Time to clear backlog', 'days', ['30', '60', '90'].map(n => [n, n + ' days'])),
    choices('Intake scenario', 'scope', [['intake', 'Current intake'], ['fixed', 'No new work']]),
    block('result', gap, ' extra completions / week'),
    meter, block('lineup', small('Now ' + rate(p.pace)), small('Target ' + p.target.toFixed(1) + ' / week')),
    forecasts);
}

function highlights(period, weekly) {
  const bar = block('highlights');
  bar.id = 'highlights';
  const stats = period.stats;
  if (stats && weekly) {
    bar.append(el('b', '', 'SAS vs prior week'));
    for (const [key, label] of [['created', 'Created'], ['completed', 'Completed'], ['canceled', 'Canceled'], ['merged', 'Merged PRs · org']]) {
      const [previous, now] = stats[key];
      bar.append(el('span', '', label + ' ', el('b', '', now + ' (' + signed(now - previous) + ')')));
    }
  } else if (stats) {
    bar.append(el('b', '', 'SAS review'), el('span', '', 'Started ', el('b', '', stats.started)),
      el('span', '', 'Urgent ', el('b', '', stats.urgent)), el('span', '', 'Urgent without owner ', el('b', '', stats.unassigned)),
      el('span', '', 'Overdue ', el('b', '', stats.overdue)), external(stats.prs + ' open PRs · org', 'pulls'));
  } else bar.append(small('No verified management figures for this period.'));
  bar.append(external('Linear', 'team'));
  if (links) {
    bar.append(external(weekly ? 'Weekly briefing' : 'Project overview', 'document', weekly ? links.weekly : links.overview),
      external('Reading list (' + links.unread.length + ')', 'document', links.review));
  }
  return bar;
}

function inventory(rows, period, start, project) {
  const repos = rows.filter(r => !r.repo.startsWith('@'));
  const cross = rows.find(r => r.repo === '@shared').open.at(-1);
  const missing = rows.find(r => r.repo === '@unmapped').open.at(-1);
  const list = block('rows');
  list.id = 'repo-list';
  const header = block('repo-row col-head', ...['Repository', 'Burndown', 'Open', 'Done / wk', 'Fixed scope', 'Extra / wk'].map(t => el('span', '', t)));
  const ranked = rows.map(row => ({ row, p: project(row) })).sort((a, b) =>
    Number(a.row.repo.startsWith('@')) - Number(b.row.repo.startsWith('@')) ||
    (b.p?.gap ?? -1) - (a.p?.gap ?? -1) || a.row.repo.localeCompare(b.row.repo));
  for (const { row, p } of ranked) {
    const link = route(el('b', '', name(row.repo)), { repo: row.repo }, 'repo-row');
    if (row.repo === state.repo) link.setAttribute('aria-current', 'true');
    if (!p) link.append(el('span', 'no-match', 'No mapped work'));
    else link.append(plot(row, start, period.date, true),
      el('span', 'open', small('Open'), p.open), el('span', 'pace', small('Done / wk'), rate(p.pace)),
      el('span', 'finish', small('Fixed scope'), estimate(p.fixed)),
      el('b', p.gap ? 'extra gap' : 'extra', small('Extra / wk'), extra(p.gap)));
    list.append(link);
  }
  return block('panel inventory', block('lineup', el('h2', '', repos.length + ' repositories'),
    small(cross + ' shared · ' + missing + ' unmatched · each issue counted once')),
    small('Ranked by extra completions per week · ' + state.days + ' days · ' + (state.scope === 'fixed' ? 'no new work' : 'current intake')),
    header, list);
}

function render() {
  if (!data) return;
  try { drawReport(); }
  catch {
    report.replaceChildren();
    notice.textContent = 'The report loaded but could not be displayed. Try another report file.';
  }
}

function drawReport() {
  const params = new URLSearchParams(host.location.hash.slice(1));
  const weekly = params.get('period') === 'weekly';
  const period = weekly ? data.weekly : data.daily;
  const row = period.rows.find(r => r.repo === params.get('repo'));
  state = { period: weekly ? 'weekly' : 'daily', days: ['30', '90'].includes(params.get('days')) ? params.get('days') : '60',
    scope: params.get('scope') === 'fixed' ? 'fixed' : 'intake', repo: row?.repo ?? '' };
  const start = offset(period.date, weekly ? -6 : -13);
  const project = item => projection(item, period.date, +state.days, state.scope === 'intake');
  const current = row || portfolio(period.rows);
  const p = project(current);
  const selector = el('select', '');
  selector.setAttribute('aria-label', 'Repository');
  selector.add(new Option('All repositories', ''));
  for (const item of period.rows) selector.add(new Option(name(item.repo), item.repo));
  selector.value = state.repo;
  selector.onchange = () => { host.location.href = address({ repo: selector.value }); };
  const date = day(period.date, true) + (weekly ? ' · week closed' : ' · ' + period.time + ' Copenhagen');
  const heading = block('lineup toolbar', block('lineup scope', selector,
    choices('Reporting period', 'period', [['daily', 'Daily'], ['weekly', 'Last week']])), small(date));
  const title = row ? name(row.repo) : 'Portfolio';
  const h1 = el('h1', '', title);
  if (row && !row.repo.startsWith('@')) h1.replaceChildren(external(title, 'repo', row.repo));
  const team = 'SAS ' + period.teams[0] + ' · WOR ' + period.teams[1];
  report.replaceChildren(heading, block('lineup heading', h1, row ? route('All repositories', { repo: '' }, 'back') : small(team + ' open')));
  if (params.get('repo') && !row) report.append(block('warning', 'Repository missing in this period. Showing the portfolio.'));
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Copenhagen' });
  if (data.daily.date < today) report.append(block('warning', 'Snapshot from ' + day(data.daily.date, true) + ' · newer work is not included.'));
  if (p) {
    const metric = (label, value, cls) => block('metric', small(label), el('strong', cls, value));
    const total = metric('Open issues', p.open);
    total.lastChild.id = 'open-total';
    const plan = capacity(p, period.date);
    const jump = el('button', 'jump', state.days + ' days · ' + extra(p.gap) + ' extra per week ↓');
    jump.type = 'button';
    jump.onclick = () => {
      plan.querySelector('a[aria-current]')?.focus({ preventScroll: true });
      plan.scrollIntoView({ block: 'center' });
    };
    report.append(block('metrics', total, metric('New / week', rate(p.arrivals)), metric('Done / week', rate(p.pace)),
      metric('Net / week', signed(p.arrivals - p.pace), p.arrivals > p.pace ? 'gap' : 'decrease')),
      jump, block('analysis', history(current, period, start), plan));
  } else report.append(block('panel', 'No mapped work for this repository. A forecast needs a verified match.'));
  const through = weekly ? period.date : offset(period.date, -1);
  report.append(highlights(period, weekly), inventory(period.rows, period, start, project),
    el('details', 'method', el('summary', '', 'How to read this report'),
      el('p', '', 'Weekly rates use 28 complete Copenhagen days, ' + day(offset(through, -27)) + ' to ' + day(through, true) + '. Only completed issues count as delivery. The dashed line follows the original issues, including reopenings. Cancellations and scope exits can lower it.'),
      el('p', '', 'The target divides open issues by weeks left, plus arrivals if selected. Extra is the shortfall against current pace. The portfolio pools capacity across both teams. Estimates count issues regardless of size.'),
      el('p', '', 'Fixed scope uses 28 days of completions. The 14-day pace tests that estimate against the latest two weeks. With intake subtracts arrivals from completions. Dates require three completions across at least two weeks and one in the last 14 days. Smaller samples show rough weeks.'),
      el('p', '', 'Repository assignment uses a unique linked pull request, then product, project or team evidence. Shared and unmatched issues appear separately. A missing match gives no forecast.')));
}

function navigate() {
  const focused = document.activeElement;
  const group = focused.closest('nav')?.getAttribute('aria-label');
  const selected = focused.closest('#repo-list') || focused === document.querySelector('.scope select') || focused.classList.contains('back');
  render();
  if (group) report.querySelector('nav[aria-label="' + group + '"] [aria-current]')?.focus({ preventScroll: true });
  if (selected) {
    report.querySelector('select')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    window.frameElement?.scrollIntoView({ block: 'nearest' });
  }
}

function privateFile(value) {
  if (!value?.links) return { data: checkDelivery(value) };
  const { overview, weekly, review, unread } = value.links;
  if (![overview, weekly, review].every(id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id))
    || !Array.isArray(unread) || !unread.every(n => Number.isSafeInteger(n) && n > 0)) throw new Error();
  return { data: checkDelivery(value.data), links: { overview, weekly, review, unread } };
}

async function start() {
  let response;
  try {
    response = await fetch('delivery.json', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
  } catch {
    notice.textContent = 'Delivery report unavailable. Reload to check your sign-in or open a report file.';
    return;
  }
  try {
    const snapshot = await response.json();
    if (snapshot === null) {
      notice.textContent = 'No delivery report in this snapshot. Open a report file below.';
      return;
    }
    data = checkDelivery(snapshot);
  } catch {
    notice.textContent = 'Invalid delivery report. Open a verified report file below.';
    return;
  }
  notice.textContent = '';
  render();
}
host.addEventListener('hashchange', navigate);
const compact = matchMedia('(max-width: 609px)');
compact.addEventListener('change', render);
const input = document.querySelector('input[type=file]');
input.disabled = true;
input.addEventListener('change', async () => {
  const file = input.files[0];
  if (!file) return;
  report.setAttribute('aria-busy', 'true');
  input.disabled = true;
  try {
    if (file.size > 2000000) throw new Error();
    const next = privateFile(JSON.parse(await file.text()));
    data = next.data;
    links = next.links;
    notice.textContent = 'Local report · reload to return to the dashboard snapshot.';
    render();
  } catch {
    notice.textContent = 'Could not read this report. Choose a valid delivery JSON file.';
  } finally {
    report.setAttribute('aria-busy', 'false');
    input.value = '';
    input.disabled = false;
    window.scrollTo(0, 0);
  }
});
start().finally(() => {
  report.setAttribute('aria-busy', 'false');
  input.disabled = false;
});
