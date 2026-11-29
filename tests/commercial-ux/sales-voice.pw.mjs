import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import { test, expect } from './fixtures.mjs';
import { customerInput, opportunityInput } from '../helpers/commercial.mjs';

test('signed-in sales voice proposes a date; approval updates Today, but rejection does not', async ({ page, app }) => {
  const [chunk] = (await readdir('.commercial-dist/_astro')).filter(name => /^sales-voice-panel\..+\.js$/.test(name));
  expect(chunk).toBeTruthy();
  const buildResult = await build({
    configFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    resolve: { alias: { '@mr-software/voice/elevenlabs-react': resolve('tests/helpers/sales-voice-fixture.mjs') } },
    build: { write: false, lib: { entry: resolve('commercial/src/scripts/sales/sales-voice-panel.mjs'), formats: ['es'] } },
  });
  const output = (Array.isArray(buildResult) ? buildResult[0] : buildResult).output.find(item => item.type === 'chunk' && item.isEntry);
  app.assetOverrides.set('/_astro/' + chunk, output.code);
  const month = new Date().toISOString().slice(0, 7);
  Object.assign(app.env, {
    SALES_ASSISTANT_ACTIONS_ENABLED: 'true', SALES_VOICE_AGENT_ID: 'agent_test',
    SALES_VOICE_AGENT_VERSION: 'version_test', SALES_VOICE_API_KEY: 'synthetic-test-key',
    SALES_VOICE_MONTHLY_USD: '1.00',
    SALES_VOICE_REVIEWED_POLICY: JSON.stringify({
      agentId: 'agent_test', versionId: 'version_test', maxSessionUsd: '0.10', openingBalanceUsd: '0',
      openingMonth: month, validUntil: new Date(Date.now() + 86_400_000).toISOString(), evidenceUrl: 'https://example.test/pricing',
    }),
    SALES_VOICE_BUDGET: { idFromName: name => name, get: () => ({
      fetch: async () => Response.json({ token: 'synthetic-test-session', maxSeconds: 120 }),
    }) },
  });
  const customer = (await app.call('POST', '/api/backoffice/customers', customerInput)).body.item;
  const op = (await app.call('POST', '/api/backoffice/opportunities', opportunityInput(customer.id))).body.item;
  const url = app.privateBase + 'backoffice/?view=opportunity&id=' + op.id;
  const read = async () => (await app.call('GET', '/api/backoffice/opportunities/' + op.id)).body.item;
  await page.goto(url);
  await page.getByRole('button', { name: 'Tal med salgsassistenten' }).click();
  const speak = page.getByRole('button', { name: 'Send testudsagn' });
  const proposal = page.getByRole('group', { name: 'Bekræft ny opfølgning' });
  await speak.click();
  await expect(proposal).toContainText(op.title);
  await expect(proposal).toContainText('5. december 2030');
  await page.getByRole('button', { name: 'Afvis' }).click();
  await expect(proposal).toHaveCount(0);
  expect((await read()).nextFollowUp).toBe(op.nextFollowUp);
  await speak.click();
  expect((await read()).nextFollowUp).toBe(op.nextFollowUp);
  await page.getByRole('button', { name: 'Bekræft dato' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Opfølgning gemt' })).toBeVisible();
  expect((await read()).nextFollowUp).toBe('2030-12-05');
  await page.reload();
  await expect(page.locator('main')).toHaveAttribute('data-ready', 'true');
  expect((await read()).revision).toBe(2);
  await page.goto(app.privateBase + 'backoffice/?view=today&date=2030-12-05');
  await expect(page.getByRole('link', { name: op.title })).toBeVisible();
});
