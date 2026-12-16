import { execFile } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { promisify } from 'node:util';
import { startSite } from './ux-site.mjs';

const exec = promisify(execFile);
// The pages are measured compressed, as visitors get them. The homepage then scores 96 to 98 on a phone,
// close to the live site, so 90 stops a real slowdown without failing on unchanged code.
export const budgets = { performance: 0.9, accessibility: 1, 'best-practices': 1, seo: 1 };
const establishedPages = ['/', '/products/shippy/', '/research/'];
const metrics = ['first-contentful-paint', 'largest-contentful-paint', 'speed-index', 'total-blocking-time', 'cumulative-layout-shift'];

export async function auditPages(baselineRoot) {
  if (baselineRoot) {
    try { await access(path.join(baselineRoot, 'da/index.html')); }
    catch (error) { if (error.code === 'ENOENT') return establishedPages; throw error; }
  }
  return [...establishedPages, '/da/'];
}

const isCloudflareChallenge = url => {
  try { return new URL(url).pathname.startsWith('/cdn-cgi/challenge-platform/'); } catch { return false; }
};

// Cloudflare adds its bot check to every live page, and that script uses deprecated browser features.
// The site cannot change it, so it does not count. Deprecated code from any other source still does.
function bestPracticesScore(result) {
  const { score, auditRefs = [] } = result.categories['best-practices'];
  const items = result.audits?.deprecations?.details?.items ?? [];
  if (result.audits?.deprecations?.score !== 0 || !items.length || !items.every(item => isCloudflareChallenge(item.source?.url))) return score;
  const counted = auditRefs.filter(({ id, weight }) => id !== 'deprecations' && weight > 0 && typeof result.audits[id]?.score === 'number');
  const weight = counted.reduce((sum, ref) => sum + ref.weight, 0);
  if (!weight) return score;
  // Two decimals and rounded down, so a failed audit can never round up to a full score.
  return Math.floor(counted.reduce((sum, ref) => sum + ref.weight * result.audits[ref.id].score, 0) / weight * 100) / 100;
}

function evidence(value, depth = 0, found = { nodes: [], sources: [] }) {
  if (!value || typeof value !== 'object' || depth > 6) return found;
  if (value.type === 'node' && typeof value.selector === 'string') found.nodes.push(value.selector);
  if (value.type === 'source-location' && typeof value.url === 'string') {
    try {
      const url = new URL(value.url);
      const component = isCloudflareChallenge(url) ? 'cloudflare-challenge'
        : url.pathname.startsWith('/.webmcp/') ? 'webmcp' : undefined;
      if (['https:', 'http:'].includes(url.protocol)) found.sources.push({ host: url.hostname, file: path.posix.basename(url.pathname), line: value.line,
        ...(component ? { component } : {}) });
    } catch { /* Inline sources do not need a URL in the stored summary. */ }
  }
  for (const child of Object.values(value)) if (typeof child === 'object') evidence(child, depth + 1, found);
  return found;
}

export function summarize(result) {
  if (result.runtimeError) throw new Error('Lighthouse did not complete; no valid score is available.');
  const scores = Object.fromEntries(Object.keys(budgets).map(category => {
    const score = result.categories?.[category]?.score;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) throw new Error(`Missing or invalid Lighthouse category: ${category}`);
    return [category, category === 'best-practices' ? bestPracticesScore(result) : score];
  }));
  return {
    lighthouseVersion: result.lighthouseVersion,
    fetchedAt: result.fetchTime,
    scores,
    metrics: Object.fromEntries(metrics.map(id => [id, result.audits?.[id]?.numericValue ?? null])),
    failedAudits: Object.entries(result.audits ?? {}).filter(([, audit]) => typeof audit.score === 'number' && audit.score < 1)
      .map(([id, audit]) => {
        const details = evidence(audit.details);
        return { id, title: audit.title, score: audit.score,
          ...(details.nodes.length ? { nodes: [...new Set(details.nodes)] } : {}),
          ...(details.sources.length ? { sources: details.sources } : {}) };
      }),
  };
}

export function violations(report) {
  return Object.entries(budgets).filter(([category, minimum]) => !(report.scores?.[category] >= minimum))
    .map(([category, minimum]) => `${category}: ${report.scores?.[category] ?? 'missing'}; minimum ${minimum}`);
}

// One lab sample moves by several points on unchanged code, so a missed budget is confirmed with two
// more samples and the gate uses the middle one. Two samples never hide a miss: the lower one is kept.
const samplesPerPage = 3;

export function medianRun(runs) {
  const performance = run => typeof run?.scores?.performance === 'number' ? run.scores.performance : -Infinity;
  return [...runs].sort((a, b) => performance(a) - performance(b))[Math.floor((runs.length - 1) / 2)];
}

const describe = report => report.error
  ?? Object.entries(report.scores).map(([key, value]) => `${key} ${Math.round(value * 100)}`).join(', ');

async function measure(base, label, page, formFactor) {
  const args = [fileURLToPath(new URL('../node_modules/lighthouse/cli/index.js', import.meta.url)), base + page,
    '--quiet', '--output=json', '--output-path=stdout', '--chrome-flags=--headless --no-sandbox',
    // The shop host is behind access until it is public. Blocking it keeps a
    // failed price read out of the console audit. The page shows no price.
    '--blocked-url-patterns=*shop.mrsoftware.dk*',
    '--only-categories=' + Object.keys(budgets).join(',')];
  if (formFactor === 'desktop') args.push('--preset=desktop');
  let measured;
  try {
    const { stdout } = await exec(process.execPath, args, { timeout: 120_000, maxBuffer: 12 * 1024 * 1024,
      env: { ...process.env, ...(process.env.UX_CHROME ? { CHROME_PATH: process.env.UX_CHROME } : {}) } });
    measured = summarize(JSON.parse(stdout));
  } catch {
    // Do not print raw browser/CLI output or persist raw reports, traces or headers.
    measured = { error: 'Lighthouse could not complete. Check Chrome availability and the public HTTP response.', scores: {}, metrics: {}, failedAudits: [] };
  }
  return { label, page, formFactor, ...measured };
}

async function audit(publicRoot, label, live = false) {
  const site = live ? null : await startSite({ publicRoot, compress: true });
  const base = live ? 'https://mrsoftware.dk' : `http://127.0.0.1:${new URL(site.base).port}`;
  const reports = [];
  try {
    const pages = await auditPages(label === 'base' ? publicRoot : undefined);
    for (const formFactor of ['mobile', 'desktop']) {
      for (const page of pages) {
        const runs = [await measure(base, label, page, formFactor)];
        if (violations(runs[0]).length) {
          while (runs.length < samplesPerPage) runs.push(await measure(base, label, page, formFactor));
        }
        const report = runs.length > 1 ? { ...medianRun(runs), samples: runs.map(run => run.scores) } : runs[0];
        reports.push(report);
        const attempts = runs.length > 1
          ? ` (median of ${runs.length} runs: ${runs.map(run => typeof run.scores.performance === 'number' ? Math.round(run.scores.performance * 100) : 'error').join('/')})`
          : '';
        console.log(`${label} ${formFactor} ${page}: ${describe(report)}${attempts}`);
      }
    }
  } finally { await site?.close(); }
  return reports;
}

export async function run({ baselineRoot, live = false, output = live ? '.local/lighthouse-live' : '.local/lighthouse' } = {}) {
  if (process.env.DASHBOARD_SNAPSHOT_DIR) throw new Error('Run the public audit without private dashboard inputs.');
  const reports = [];
  if (baselineRoot) reports.push(...await audit(path.resolve(baselineRoot), 'base'));
  reports.push(...await audit(undefined, live ? 'production' : 'candidate', live));
  await mkdir(output, { recursive: true });
  // Persist only selected public scores/metrics. Raw Lighthouse JSON stays in memory.
  await writeFile(path.join(output, 'summary.json'), JSON.stringify({ budgets, reports }, null, 2) + '\n');
  const rows = reports.map(report => `| ${report.label} | ${report.formFactor} | ${report.page} | ${Object.keys(budgets).map(key => typeof report.scores[key] === 'number' ? Math.round(report.scores[key] * 100) : 'error').join(' | ')} |`);
  await writeFile(path.join(output, 'summary.md'), '# Lighthouse lab audit\n\n' + (live ? 'Public production pages.' : 'Base and candidate public assets use the same local server, Lighthouse version and runner.') + ' A page that misses a budget is measured twice more; the gate uses the median run. Lab scores are not field Core Web Vitals or proof of Google indexing.\n\n| Source | Profile | Page | Performance | Accessibility | Best practices | SEO |\n|---|---|---|---:|---:|---:|---:|\n' + rows.join('\n') + '\n');
  const failures = reports.flatMap(report => (report.error ? [report.error] : report.label === 'base' ? [] : violations(report))
    .map(message => `${report.label} ${report.formFactor} ${report.page}: ${message}${report.samples
      ? ` (samples: ${report.samples.map(sample => typeof sample.performance === 'number' ? sample.performance : 'error').join(', ')})`
      : ''}`));
  if (failures.length) throw new Error('Lighthouse budgets failed:\n' + failures.join('\n'));
  return reports;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const index = process.argv.indexOf('--baseline-root');
  if (index !== -1 && !process.argv[index + 1]) throw new Error('--baseline-root requires a directory.');
  const live = process.argv.includes('--live');
  if (live && index !== -1) throw new Error('Choose a public production audit or a local comparison.');
  await run({ baselineRoot: index === -1 ? undefined : process.argv[index + 1], live });
}
