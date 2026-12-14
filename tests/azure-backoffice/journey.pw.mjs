import { test, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backofficeHost, createAzureBackofficeHandler, loadAzureBackofficeShell } from '../../tools/azure-backoffice-origin.mjs';
import { packageAzureBackoffice } from '../../tools/package-azure-backoffice.mjs';

let scratch, handle;
const origin = 'https://' + backofficeHost;
const sub = '11111111-1111-4111-8111-111111111111';

test.beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'azure-backoffice-ux-'));
  const output = join(scratch, 'shell');
  await packageAzureBackoffice(output);
  handle = createAzureBackofficeHandler({
    shell: await loadAzureBackofficeShell(output),
    env: { AUTHY_CLIENT_ID: '22222222-2222-4222-8222-222222222222', BACKOFFICE_PEOPLE: sub + '=person@example.test' },
    authy: { verify: async () => ({ sub }) },
  });
});
test.afterAll(async () => { if (scratch) await rm(scratch, { recursive: true, force: true }); });

test('private shell explains migration; opening an old module never shows empty data', async ({ context, page, isMobile }) => {
  // No network access: same-origin commerce code is routed to the packaged
  // Fetch handler with a fixture identity; every other request is aborted.
  const unexpected = [];
  const badAssets = [];
  await context.route('**/*', async route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin) {
      unexpected.push(request.url());
      await route.abort();
      return;
    }
    const result = await handle(new Request(request.url(), { method: request.method(), headers: await request.allHeaders() }));
    if (request.resourceType() !== 'document' && !result.ok) badAssets.push(request.url());
    await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: Buffer.from(await result.arrayBuffer()) });
  });
  const shell = await page.goto(origin + '/backoffice/');
  expect(shell.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Backoffice', exact: true })).toBeVisible();
  await expect(page.getByText('Private Azure migration preview.')).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('navigation', { name: 'Backoffice' }).getByRole('link', { name: 'YouTube' }).click();
  await expect(page.getByRole('heading', { name: 'Module unavailable' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to Backoffice' }).click();
  await expect(page.getByRole('heading', { name: 'Backoffice', exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(badAssets).toEqual([]);
});
