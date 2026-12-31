import catalogue from '../vendor/argos-translation/v1/model_catalogue.json' with { type: 'json' };
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { applyEditorialTranslations, editorialTextLimits, editorialTexts, validateEditorialTranslation } from '../vendor/boney/cms-v1/translation.js';
import { encodeArgosJob } from './argos-queue.mjs';
import { cmsSnapshotPages, editorialEntries } from './editorial-config.mjs';

const table = 'editorial_locale_drafts_v1';
const localesTable = 'editorial_translation_languages_v1';
const encoder = new TextEncoder();
const sendLimit = 6;
const attemptsLimit = 3;
const ttl = 15 * 60_000;
const targetCodes = new Set(catalogue.targets.map(target => target.locale));
const rtl = new Set(['ar', 'fa', 'he', 'ur']);
const displayNames = new Intl.DisplayNames(['da'], { type: 'language' });
export const editorialTargetLocales = catalogue.targets.map(({ locale, name }) => ({
  locale, label: displayNames.of(locale) === locale ? name : displayNames.of(locale), dir: rtl.has(locale) ? 'rtl' : 'ltr',
})).sort((a, b) => a.label.localeCompare(b.label, 'da'));

const db = env => env.EDITORIAL_CMS.withSession('first-primary');
export const languagePage = entry => cmsSnapshotPages.find(page => page.entries.includes(entry))?.entry ?? entry;
export const isEditorialTarget = locale => targetCodes.has(locale);
export const localeDirection = locale => rtl.has(locale) ? 'rtl' : 'ltr';

export function validatedTargetLocales(value) {
  if (!Array.isArray(value) || value.length > targetCodes.size || new Set(value).size !== value.length ||
      !value.every(locale => targetCodes.has(locale))) throw new CmsError('invalid_request');
  return [...value].sort();
}

export async function pageLanguageSelection(env, entry) {
  const row = await db(env).prepare(`SELECT locales FROM ${localesTable} WHERE page=?`).bind(languagePage(entry)).first();
  return row ? JSON.parse(row.locales) : [];
}

function splitFields(source) {
  const batches = [];
  let batch = [];
  let bytes = 2;
  for (const [id, text] of source) {
    if (!text.trim()) continue;
    const field = { id, text };
    const size = encoder.encode(JSON.stringify(field)).length + 1;
    if (batch.length === 128 || (batch.length && bytes + size > 6000)) {
      batches.push(JSON.stringify(batch));
      batch = [];
      bytes = 2;
    }
    batch.push(field);
    bytes += size;
  }
  if (batch.length) batches.push(JSON.stringify(batch));
  return batches;
}

export async function prepareLocaleDrafts(env, entry, revision, fields, requested) {
  const locales = requested ?? await pageLanguageSelection(env, entry);
  const page = languagePage(entry);
  const content = revision?.content.da;
  if (!locales.length || !content) return requested === undefined ? undefined : { page, locales, jobs: [] };
  const batches = splitFields(editorialTexts(content, fields));
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([catalogue.indexRevision, batches])));
  const source = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  revision.translationSource = source;
  return {
    page, locales: requested,
    jobs: locales.flatMap(locale => batches.map((text, part) => ({
      id: crypto.randomUUID(), entry, page, source, locale, part, fields: text,
    }))),
  };
}

// Every row is conditional on the source draft compare-and-exchange in the same D1 batch.
export function localeDraftStatements(database, keys, version, { page, locales, jobs }) {
  const exists = `EXISTS (SELECT 1 FROM editorial_documents_v1 WHERE product=? AND tenant=? AND site=? AND entry=? AND version=?)`;
  const statements = [];
  if (locales !== undefined) statements.push(database.prepare(
    `INSERT INTO ${localesTable}(page,locales) SELECT ?,? WHERE ${exists}
     ON CONFLICT(page) DO UPDATE SET locales=excluded.locales`,
  ).bind(page, JSON.stringify(locales), ...keys, version));
  if (jobs.length) statements.push(database.prepare(
    `INSERT INTO ${table}(job_id,entry,page,source,locale,part,fields)
     SELECT json_extract(value,'$.id'),json_extract(value,'$.entry'),json_extract(value,'$.page'),
       json_extract(value,'$.source'),json_extract(value,'$.locale'),json_extract(value,'$.part'),json_extract(value,'$.fields')
     FROM json_each(?) WHERE ${exists}
     ON CONFLICT(entry,source,locale,part) DO UPDATE SET job_id=excluded.job_id,state='pending',attempts=0,due_ms=0
     WHERE ${table}.state='obsolete'`,
  ).bind(JSON.stringify(jobs), ...keys, version));
  return statements;
}

export async function localeDraftOverview(env, entry, draft) {
  const selected = await pageLanguageSelection(env, entry);
  const drafts = draft?.translationSource ? (await db(env).prepare(
    `SELECT locale, CASE WHEN SUM(state='ready')=COUNT(*) THEN 'ready'
      WHEN SUM(state='failed')>0 THEN 'failed' ELSE 'pending' END AS status
     FROM ${table} WHERE entry=? AND source=? GROUP BY locale`,
  ).bind(entry, draft.translationSource).all()).results.filter(row => selected.includes(row.locale)) : [];
  return { targets: editorialTargetLocales, selected, drafts };
}

export async function readLocaleDraft(env, entry, draft, locale, catalogueFields) {
  if (!isEditorialTarget(locale) || !draft?.translationSource || !(await pageLanguageSelection(env, entry)).includes(locale)) {
    throw new CmsError('translation_job_not_found');
  }
  const { results } = await db(env).prepare(`SELECT state,result FROM ${table} WHERE entry=? AND source=? AND locale=? ORDER BY part`)
    .bind(entry, draft.translationSource, locale).all();
  if (!results.length || results.some(row => row.state !== 'ready')) throw new CmsError('translation_job_not_found');
  const translated = structuredClone(draft.content.da);
  applyEditorialTranslations(translated, results.flatMap(row => JSON.parse(row.result)), catalogueFields);
  return translated;
}

const current = `EXISTS (
  SELECT 1 FROM editorial_documents_v1 d JOIN ${localesTable} p ON p.page=j.page,
  json_each(d.state,'$.revisions') r
  WHERE d.product='website' AND d.tenant='mr-software' AND d.site='company' AND d.entry=j.entry
  AND json_extract(r.value,'$.info.id')=json_extract(d.state,'$.draft')
  AND json_extract(r.value,'$.translationSource')=j.source
  AND j.locale IN (SELECT value FROM json_each(p.locales))
)`;

// The newest draft of each entry and the Danish text its translations were made from.
const drafts = `SELECT d.entry, json_extract(r.value,'$.translationSource') AS source
  FROM editorial_documents_v1 d, json_each(d.state,'$.revisions') r
  WHERE d.product='website' AND d.tenant='mr-software' AND d.site='company'
  AND json_extract(r.value,'$.info.id')=json_extract(d.state,'$.draft')`;

function cellStatus(row) {
  // A translation of an earlier Danish text, or one stopped while its language
  // was not chosen, is never sent again: the part has to be saved again.
  if (!row) return 'missing';
  if (!row.parts || row.obsolete) return 'outdated';
  if (row.failed) return 'failed';
  if (row.ready === row.parts) return 'ready';
  return row.queued ? 'queued' : 'pending';
}

// Every entry with the languages chosen for its page and how far the
// translation of its newest draft is in each. A language that is not chosen
// for the page has no cell, whatever rows an earlier choice left behind.
export async function localeDraftMatrix(env) {
  const cx = db(env);
  const [pages, rows, queue] = await Promise.all([
    cx.prepare(`SELECT page,locales FROM ${localesTable}`).all(),
    cx.prepare(
      `SELECT j.entry, j.locale, COUNT(c.entry) AS parts,
        SUM(c.entry IS NOT NULL AND j.state='ready') AS ready, SUM(c.entry IS NOT NULL AND j.state='failed') AS failed,
        SUM(c.entry IS NOT NULL AND j.state='queued') AS queued, SUM(c.entry IS NOT NULL AND j.state='obsolete') AS obsolete,
        MAX(CASE WHEN c.entry IS NOT NULL AND j.state='failed' THEN j.attempts ELSE 0 END) AS attempts
       FROM ${table} j LEFT JOIN (${drafts}) c ON c.entry=j.entry AND c.source=j.source GROUP BY j.entry, j.locale`,
    ).all(),
    cx.prepare(
      `SELECT COALESCE(SUM(state='queued'),0) AS sending, COALESCE(SUM(state='pending' AND ${current}),0) AS waiting FROM ${table} j`,
    ).first(),
  ]);
  const selections = new Map(pages.results.map(row => [row.page, JSON.parse(row.locales)]));
  const cells = new Map(rows.results.map(row => [row.entry + ' ' + row.locale, row]));
  return {
    targets: editorialTargetLocales,
    attemptsLimit,
    queue: { limit: sendLimit, sending: queue.sending, waiting: queue.waiting },
    entries: Object.keys(editorialEntries).map(entry => ({
      entry,
      drafts: (selections.get(languagePage(entry)) ?? []).map(locale => {
        const row = cells.get(entry + ' ' + locale);
        const status = cellStatus(row);
        return { locale, status, ...(status === 'failed' && { attempts: row.attempts }) };
      }),
    })),
  };
}

// The queue only sends a waiting part, so a failed one stays failed until it is
// put back in line with its attempts counted from the start.
export async function retryLocaleDraft(env, entry, locale) {
  if (!Object.hasOwn(editorialEntries, entry)) throw new CmsError('unknown_entry');
  if (!isEditorialTarget(locale)) throw new CmsError('invalid_request');
  const { meta } = await db(env).prepare(
    `UPDATE ${table} AS j SET state='pending',attempts=0,due_ms=0 WHERE entry=? AND locale=? AND state='failed' AND ${current}`,
  ).bind(entry, locale).run();
  if (!meta.changes) throw new CmsError('translation_job_not_found');
  return { retried: meta.changes };
}

export async function acceptLocaleDraftReply(env, reply) {
  const cx = db(env);
  const row = await cx.prepare(`SELECT entry,fields,state FROM ${table} WHERE job_id=?`).bind(reply.jobId).first();
  if (!row) return false;
  if (row.state !== 'queued') return true;
  const fields = JSON.parse(row.fields);
  const translated = Array.isArray(reply.translations) && reply.translations.length === fields.length
    ? fields.map(({ id }, index) => {
      const text = reply.translations[index];
      return { id, text: typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : text };
    }) : null;
  const valid = validateEditorialTranslation({ document: { entry: row.entry }, expectedVersion: null, sourceLocale: 'da', fields: translated },
    editorialTextLimits(editorialEntries[row.entry], fields));
  await cx.prepare(
    `UPDATE ${table} AS j SET state=CASE WHEN NOT ${current} THEN 'obsolete' ELSE ? END,
       result=CASE WHEN ${current} THEN ? ELSE NULL END WHERE job_id=? AND state='queued'`,
  ).bind(valid ? 'ready' : 'failed', valid ? JSON.stringify(translated) : null, reply.jobId).run();
  return true;
}

export async function localeQueueHasWork(env) {
  return Boolean(await db(env).prepare(
    `SELECT 1 FROM ${table} j WHERE state='queued' OR (state='pending' AND due_ms<=? AND ${current}) LIMIT 1`,
  ).bind(Date.now()).first());
}

export async function dispatchLocaleDrafts(env, transport, clock = Date.now) {
  const cx = db(env);
  await cx.prepare(
    `UPDATE ${table} AS j SET state=CASE WHEN NOT ${current} THEN 'obsolete' WHEN attempts>=? THEN 'failed' ELSE 'pending' END
     WHERE job_id IN (SELECT job_id FROM ${table} WHERE state='queued' AND due_ms<=? LIMIT 20)`,
  ).bind(attemptsLimit, clock()).run();
  const { count } = await cx.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE state='queued'`).first();
  if (count >= sendLimit) return;
  const { results } = await cx.prepare(
    `SELECT job_id,locale,fields FROM ${table} j WHERE state='pending' AND due_ms<=? AND ${current} ORDER BY due_ms,locale,part LIMIT ?`,
  ).bind(clock(), sendLimit - count).all();
  for (const row of results) {
    const claim = await cx.prepare(
      `UPDATE ${table} SET state='queued',attempts=attempts+1,due_ms=? WHERE job_id=? AND state='pending'
       AND (SELECT COUNT(*) FROM ${table} WHERE state='queued') < ?`,
    ).bind(clock() + ttl, row.job_id, sendLimit).run();
    if (claim.meta.changes !== 1) continue;
    try {
      const request = { from: 'da', to: row.locale, texts: JSON.parse(row.fields).map(field => field.text) };
      await transport.submit(encodeArgosJob(row.job_id, request));
    } catch {
      await cx.prepare(
        `UPDATE ${table} SET state=CASE WHEN attempts>=? THEN 'failed' ELSE 'pending' END,due_ms=? WHERE job_id=? AND state='queued'`,
      ).bind(attemptsLimit, clock() + 60_000, row.job_id).run();
    }
  }
}
