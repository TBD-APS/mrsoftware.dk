import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildAzureHomeCatalogue } from '../tools/platform-azure-home-catalogue.mjs';
import { createHomepageSuggester, homepageSuggestionInput, validatedHomepageSuggestion } from '../cms/platform-cms-suggestion.mjs';

const seed = JSON.parse(await readFile(new URL('../tools/azure-homepage-content.json', import.meta.url), 'utf8'));
const fields = buildAzureHomeCatalogue(seed).documents['home-page'].fields;
const body = {locale: 'da', module: 'hero', description: 'Gør overskriften kortere.', expectedVersion: null};

test('suggestions see only selected locale and section, and refuse a stale editor', () => {
  const record = {version: null, fields};
  const admitted = homepageSuggestionInput(body, record);
  assert.equal(admitted.fields.length, 2);
  assert.deepEqual(admitted.fields.map(field => field.text), Object.values(seed.locales.da.hero));
  assert.equal(homepageSuggestionInput(body, {...record, version: 'latest'}), null);
  assert.equal(homepageSuggestionInput({...body, module: 'private'}, record), null);
  assert.equal(homepageSuggestionInput({...body, locale: 'xx'}, record), null);
  assert.equal(homepageSuggestionInput(body, {...record, fields: fields.slice(0, 5)}), null);
});

test('preview filters unchanged text and rejects markup, duplicates and out-of-scope edits', () => {
  const input = homepageSuggestionInput(body, {version: null, fields});
  const [{id, text, maxLength}] = input.fields;
  const change = {id, text: 'Kortere overskrift'};
  assert.deepEqual(validatedHomepageSuggestion({changes: [{id, text}]}, input), []);
  assert.deepEqual(validatedHomepageSuggestion({changes: [change]}, input), [change]);
  for (const changes of [[{id, text: '<em>hej</em>'}], [{id, text: 'x'.repeat(maxLength + 1)}], [
    {id: fields.find(field => field.label.startsWith('Kontakt')).id, text: 'forkert sektion'},
  ], [change, change]]) assert.throws(() => validatedHomepageSuggestion({changes}, input), /Invalid suggestion/);
});

test('provider is off by default and sends only bounded copy and schema', async () => {
  assert.equal(createHomepageSuggester({MR_CMS_CEREBRAS_KEY: 'fixture'}), undefined);
  const input = homepageSuggestionInput(body, {version: null, fields});
  const answer = {changes: [{id: input.fields[0].id, text: 'Et forslag'}]};
  const run = createHomepageSuggester({
    MR_CMS_SUGGEST_ENABLED: 'true', MR_CMS_CEREBRAS_MODEL: 'fixture-model', MR_CMS_CEREBRAS_KEY: 'fixture-key',
  }, async (url, opts) => {
    assert.equal(url, 'https://api.cerebras.ai/v1/chat/completions');
    assert.equal(opts.redirect, 'error');
    const sent = JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(sent.messages[1].content), input);
    assert.equal(sent.response_format.json_schema.strict, true);
    assert.doesNotMatch(opts.body, /fixture-key|organizationId|installationId|expectedVersion/);
    return Response.json({choices: [{finish_reason: 'stop', message: {content: JSON.stringify(answer)}}]});
  });
  assert.deepEqual(await run(input, new AbortController().signal), answer);
});
