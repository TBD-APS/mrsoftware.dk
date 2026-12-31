import test from 'node:test';
import assert from 'node:assert/strict';
import { languageMatrix, matrixSummary, statusLabels } from '../commercial/src/scripts/editorial-languages.mjs';

const targets = [{ locale: 'ar', label: 'arabisk' }, { locale: 'pt-BR', label: 'brasiliansk portugisisk' }, { locale: 'de', label: 'tysk' }];

test('the table has a row per part with a chosen language and a column per language chosen anywhere', () => {
  const matrix = languageMatrix({ targets, entries: [
    { entry: 'home-hero', drafts: [{ locale: 'de', status: 'ready' }, { locale: 'pt-BR', status: 'failed', attempts: 3 }] },
    { entry: 'pricing-page', drafts: [{ locale: 'de', status: 'missing' }] },
    { entry: 'contact-page', drafts: [] },
    { entry: 'terms-page', drafts: [] },
  ] });
  // Columns keep the order of the language list, and a language nobody chose has none.
  assert.deepEqual(matrix.columns.map(target => target.locale), ['pt-BR', 'de']);
  assert.deepEqual(matrix.rows, [
    { entry: 'home-hero', cells: [{ locale: 'pt-BR', status: 'failed', attempts: 3 }, { locale: 'de', status: 'ready' }] },
    // Portuguese is not chosen for the price page: the cell is off, not missing.
    { entry: 'pricing-page', cells: [{ locale: 'pt-BR', status: 'off' }, { locale: 'de', status: 'missing' }] },
  ]);
  assert.equal(matrix.unchosen, 2);
  assert.equal(matrixSummary(matrix, 49), '2 af 49 sprog er valgt · 1 klar · 1 mislykket · 1 ikke startet');
  for (const row of matrix.rows) for (const cell of row.cells) assert.ok(statusLabels[cell.status]);
});

test('nothing chosen gives an empty table', () => {
  const matrix = languageMatrix({ targets, entries: [{ entry: 'home-hero', drafts: [] }] });
  assert.deepEqual([matrix.columns, matrix.rows, matrix.unchosen], [[], [], 1]);
  assert.equal(matrixSummary(matrix, 49), '0 af 49 sprog er valgt');
});
