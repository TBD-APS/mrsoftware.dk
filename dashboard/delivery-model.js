// The Worker build and the in-browser reader accept the same aggregate-only format.
function requireValid(value) {
  if (!value) throw new Error('Invalid delivery snapshot');
}
function shape(value, fields) {
  const keys = fields.split(' ');
  requireValid(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e7;
const counts = (v, length) => Array.isArray(v) && v.length === length && v.every(count);
const sum = values => values.reduce((a, b) => a + b, 0);

export function offset(date, days) {
  return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

function checkPeriod(period, weekly) {
  shape(period, 'date teams rows' + (weekly ? '' : ' time') + (period?.stats === undefined ? '' : ' stats'));
  const { date, time, rows, teams, stats } = period;
  requireValid(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date)
    && Number.isFinite(Date.parse(date)) && offset(date, 0) === date);
  requireValid(weekly ? new Date(date).getUTCDay() === 0 : typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time));
  requireValid(counts(teams, 2) && Array.isArray(rows) && rows.length >= 3 && rows.length <= 1000);
  const names = new Set();
  for (const row of rows) {
    shape(row, 'repo mapped open left done canceled removed weeks new');
    const { repo, mapped, open, left, done, canceled, removed, weeks } = row;
    requireValid(typeof repo === 'string' && (/^[a-zA-Z0-9._-]{1,100}$/.test(repo) && !['.', '..'].includes(repo)
      || repo === '@shared' || repo === '@unmapped') && !names.has(repo.toLowerCase()));
    names.add(repo.toLowerCase());
    const length = weekly ? 8 : 15;
    requireValid(typeof mapped === 'boolean' && counts(open, length) && counts(left, length)
      && counts(weeks, 4) && [done, canceled, removed, row.new].every(count));
    requireValid(left[0] === open[0] && left.every((n, i) => n <= open[i] && n <= open[0])
      && left.at(-1) + done + canceled + removed === open[0]);
    requireValid(mapped || !(sum(open) + sum(weeks) + row.new));
  }
  requireValid(names.has('@shared') && names.has('@unmapped') && sum(teams) === sum(rows.map(r => r.open.at(-1))));
  if (stats === undefined) return;
  if (weekly) {
    shape(stats, 'created completed canceled merged');
    requireValid(Object.values(stats).every(pair => counts(pair, 2)));
  } else {
    shape(stats, 'started urgent unassigned overdue prs');
    requireValid(Object.values(stats).every(count) && stats.unassigned <= stats.urgent
      && Math.max(stats.started, stats.urgent, stats.overdue) <= teams[0]);
  }
}

export function checkDelivery(data) {
  shape(data, 'version daily weekly');
  requireValid(data.version === 1);
  checkPeriod(data.daily, false);
  checkPeriod(data.weekly, true);
  requireValid(data.weekly.date < data.daily.date && data.weekly.date >= offset(data.daily.date, -7));
  return data;
}

export function portfolio(rows) {
  const total = field => sum(rows.map(row => row[field]));
  const series = field => rows[0][field].map((_, i) => sum(rows.map(row => row[field][i])));
  return {
    mapped: true, open: series('open'), left: series('left'), weeks: series('weeks'),
    done: total('done'), canceled: total('canceled'), removed: total('removed'), new: total('new'),
  };
}

// Four complete seven-day buckets. Cancellations and scope exits never count as throughput.
export function projection(row, date, days, intake = true) {
  if (!row.mapped) return null;
  const open = row.open.at(-1);
  const done = sum(row.weeks);
  const recent = sum(row.weeks.slice(-2));
  const thin = done < 3 || row.weeks.filter(Boolean).length < 2 || !recent;
  function estimate(n, window) {
    if (!open) return 'Clear';
    if (n < 0) return 'Growing';
    if (!done) return 'No completions';
    if (n === 0) return 'Flat';
    const duration = Math.ceil(open * window / n);
    if (duration > 365000) return 'Over 1,000 years';
    if (thin) return '≈' + Math.ceil(duration / 7) + ' weeks';
    return offset(date, duration);
  }
  const pace = done / 4;
  const arrivals = row.new / 4;
  const target = open * 7 / days + (intake ? arrivals : 0);
  return {
    open, pace, arrivals, target, gap: Math.max(0, target - pace),
    fixed: estimate(done, 28), recent: recent ? estimate(recent, 14) : 'No recent completions',
    net: estimate(done - row.new, 28),
  };
}
