import test from 'node:test';
import assert from 'node:assert/strict';
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { editorialChangeBriefs } from '../cms/editorial-change-briefs.mjs';

const id = '00000000-0000-4000-8000-000000000099';
const store = { read: async () => null, compareExchange: async () => true };
const brief = input => editorialChangeBriefs(store, {
  action: 'change-brief', input, subject: 'editor', permissions: ['edit'], authoring: true,
});

test('a section on a page without section titles is invalid content', async () => {
  await assert.rejects(
    () => brief({ page: 'contact-page', section: 'hero', description: 'Fix the heading', id }),
    error => error instanceof CmsError && error.code === 'invalid_content',
  );
});

test('a page without section titles still accepts a brief that names no section', async () => {
  const saved = await brief({ page: 'contact-page', section: null, description: 'A private note', id });
  assert.equal(saved.brief.page, 'contact-page');
  assert.equal(saved.brief.section, null);
});

test('the homepage still accepts one of its own sections', async () => {
  const saved = await brief({ page: 'home', section: 'hero', description: 'Shorten the top', id });
  assert.equal(saved.brief.section, 'hero');
});
