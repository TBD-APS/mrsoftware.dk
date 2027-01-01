import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { localeDraftStatements } from './editorial-locale-drafts.mjs';

const readSql = `SELECT version, state FROM editorial_documents_v1
  WHERE product = ? AND tenant = ? AND site = ? AND entry = ?`;
const insertSql = `INSERT INTO editorial_documents_v1 (product, tenant, site, entry, version, state)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT (product, tenant, site, entry) DO NOTHING`;
// Only the audit trail of each entry in one site, not its revisions. A row
// without one has nothing to list and is left out, so it cannot hide the rest.
const auditSql = `SELECT entry, json_extract(state, '$.audit') AS audit FROM editorial_documents_v1
  WHERE product = ? AND tenant = ? AND site = ? AND json_type(state, '$.audit') = 'array' ORDER BY entry`;
const updateSql = `UPDATE editorial_documents_v1 SET version = ?, state = ?
  WHERE product = ? AND tenant = ? AND site = ? AND entry = ? AND version = ?`;

const address = ({ scope: { product, tenant, site }, entry }) => [product, tenant, site, entry];

export function createD1EditorialStore(database) {
  return {
    async read(document) {
      let row;
      try {
        // A new primary read for every pointer lookup, even with read replication enabled.
        row = await database.withSession('first-primary').prepare(readSql).bind(...address(document)).first();
      } catch {
        throw new CmsError('store_unavailable');
      }
      if (row === null) return null;
      try {
        const state = JSON.parse(row.state);
        if (state.version !== row.version || !['revisions', 'audit', 'receipts'].every(key => Array.isArray(state[key]))) {
          throw new CmsError('invalid_content');
        }
        return state;
      } catch {
        throw new CmsError('invalid_content');
      }
    },
    async audits({ product, tenant, site }) {
      let rows;
      try {
        rows = (await database.withSession('first-primary').prepare(auditSql).bind(product, tenant, site).all()).results;
      } catch {
        throw new CmsError('store_unavailable');
      }
      try {
        return rows.map(({ entry, audit }) => {
          const items = JSON.parse(audit);
          if (!Array.isArray(items)) throw new CmsError('invalid_content');
          return { entry, audit: items };
        });
      } catch {
        throw new CmsError('invalid_content');
      }
    },
    async compareExchange(document, expectedVersion, next, translation) {
      try {
        // State, public pointer, immutable revisions, audit and receipts commit in one SQL write.
        const keys = address(document);
        const values = [next.version, JSON.stringify(next)];
        const statement = expectedVersion === null
          ? database.prepare(insertSql).bind(...keys, ...values)
          : database.prepare(updateSql).bind(...values, ...keys, expectedVersion);
        const [result, ...queued] = translation
          ? await database.batch([statement, ...localeDraftStatements(database, keys, next.version, translation)])
          : [await statement.run()];
        if (queued.some(item => !item.success)) throw new CmsError('store_unavailable');
        if (result.success && [0, 1].includes(result.meta?.changes)) return result.meta.changes === 1;
      } catch {
        throw new CmsError('store_unavailable');
      }
      throw new CmsError('store_unavailable');
    },
  };
}
