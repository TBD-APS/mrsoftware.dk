import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { createArgosQueue, encodeArgosJob, validArgosJobId } from './argos-queue.mjs';

const table = 'editorial_translation_jobs_v1';
const expiryMs = 15 * 60 * 1000;
const retainedMs = 24 * 60 * 60 * 1000;
const jobsPerWindow = 12;
const encoder = new TextEncoder();
const readSql = 'SELECT * FROM ' + table + ' WHERE job_id = ?';

export function translationJobs(env, { subject, readVersion, validateResult, acceptLocaleReply, queue = () => createArgosQueue(env), clock = Date.now }) {
  const db = () => env.EDITORIAL_CMS.withSession('first-primary');
  function owned(row) {
    if (!row || row.actor !== subject) throw new CmsError('translation_job_not_found');
    return row;
  }
  async function view(row, version = readVersion) {
    if (await version(row.entry) !== row.expected_version) throw new CmsError('stale_version');
    if (row.expires_ms <= clock() && !['ready', 'failed'].includes(row.state)) {
      return { jobId: row.job_id, status: 'failed', error: 'translation_unavailable' };
    }
    const result = row.result ? JSON.parse(row.result) : {};
    return { jobId: row.job_id, status: row.state, version: row.expected_version, locale: row.locale, ...result };
  }
  async function processReply(transport) {
    const message = await transport.receive();
    if (!message) return false;
    const { reply } = message;
    if (reply && !(await acceptLocaleReply?.(reply))) {
      const cx = db();
      const row = await cx.prepare(readSql).bind(reply.jobId).first();
      if (row && (row.state === 'queued' || row.state === 'submitting') && row.expires_ms > clock() &&
          await readVersion(row.entry) === row.expected_version) {
        let result;
        if (reply.error) result = { error: 'translation_unavailable' };
        else {
          const ids = JSON.parse(row.field_ids);
          const fields = ids.map((id, i) => ({ id, text: reply.translations[i]?.replace(/\s+/gu, ' ').trim() }));
          result = ids.length === reply.translations.length && await validateResult(row.entry, row.expected_version, row.locale, fields)
            ? { fields } : { error: 'invalid_translation' };
        }
        await cx.prepare("UPDATE " + table + " SET state=?, result=? WHERE job_id=? AND expires_ms>? AND state IN ('submitting','queued')")
          .bind(result.error ? 'failed' : 'ready', JSON.stringify(result), row.job_id, clock()).run();
      }
    }
    // Both ledgers persist before acknowledgement and leave terminal results intact on replay.
    await transport.acknowledge(message);
    return true;
  }
  return {
    processReply,
    async submit({ document, jobId, version, locale, fields, sourceLocale }) {
      const fieldIds = JSON.stringify(fields.map(field => field.id));
      const encoded = encodeArgosJob(jobId, { from: sourceLocale, to: locale, texts: fields.map(field => field.text) });
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([document.entry, version, fieldIds, encoded]))));
      const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
      const cx = db();
      await cx.prepare(
        'INSERT INTO ' + table + " (job_id,actor,entry,expected_version,locale,field_ids,input_hash,expires_ms,state) SELECT ?,?,?,?,?,?,?,?,'submitting' WHERE (SELECT COUNT(*) FROM " + table + " WHERE actor=? AND expires_ms>?) < ? ON CONFLICT(job_id) DO NOTHING",
      ).bind(jobId, subject, document.entry, version, locale, fieldIds, hash, clock() + expiryMs, subject, clock(), jobsPerWindow).run();
      const saved = await cx.prepare(readSql).bind(jobId).first();
      if (!saved) throw new CmsError('translation_rate_limited');
      const row = owned(saved);
      if (row.input_hash !== hash) throw new CmsError('idempotency_key_reused');
      if (row.state === 'submitting' && row.expires_ms > clock()) {
        // An ambiguous enqueue failure can resend the same ID. Only the first
        // reply may settle the ledger; retries never publish or modify a draft.
        await queue().submit(encoded);
        await cx.prepare("UPDATE " + table + " SET state='queued' WHERE job_id=? AND state='submitting'").bind(jobId).run();
      }
      return view(owned(await cx.prepare(readSql).bind(jobId).first()));
    },
    async status(jobId) {
      if (!validArgosJobId(jobId)) throw new CmsError('invalid_request');
      return view(owned(await db().prepare(readSql).bind(jobId).first()));
    },
    async collect(jobId) {
      if (!validArgosJobId(jobId)) throw new CmsError('invalid_request');
      const cx = db();
      const requested = owned(await cx.prepare(readSql).bind(jobId).first());
      const initial = await view(requested);
      if (initial.status === 'ready' || initial.status === 'failed') return initial;
      await processReply(queue());
      await cx.prepare('DELETE FROM ' + table + ' WHERE job_id IN (SELECT job_id FROM ' + table + ' WHERE expires_ms < ? LIMIT 10)')
        .bind(clock() - retainedMs).run();
      return view(owned(await cx.prepare(readSql).bind(jobId).first()));
    },
  };
}
