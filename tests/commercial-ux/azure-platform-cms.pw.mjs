import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { packageAzurePlatformCms } from '../../tools/package-azure-platform-cms.mjs';
import { fakeAuthy, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';
const editor = origin + '/backoffice/cms/platform/';
const cookie = { name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: origin, secure: true, httpOnly: true };

async function routeOnlyToLocalOrigin(context, port) {
  await context.route('**/*', async route => {
    const browserRequest = route.request();
    const url = new URL(browserRequest.url());
    if (url.origin !== origin) return route.abort();
    const headers = { ...await browserRequest.allHeaders(), host: url.host };
    const result = await new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: url.pathname + url.search,
        method: browserRequest.method(), headers }, res => {
        const parts = [];
        res.on('data', chunk => parts.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode,
          headers: Object.fromEntries(Object.entries(res.headers).filter(([, value]) => typeof value === 'string')),
          body: Buffer.concat(parts) }));
        res.on('error', reject);
      });
      req.on('error', reject);
      req.end(browserRequest.postDataBuffer() ?? undefined);
    });
    await route.fulfill(result);
  });
}

test('the Azure-only browser bundle saves and reopens a private bilingual draft', async ({ context, page, browser }) => {
  const temp = await mkdtemp(join(tmpdir(), 'platform-cms-ux-'));
  const root = join(temp, 'bundle');
  const platform = platformFixture();
  let server, fresh;
  try {
    await packageAzurePlatformCms('.commercial-dist', root);
    server = await createAzurePlatformCmsOrigin(root, { ...settings, PLATFORM_CMS_PRIVATE_BACKEND: privateBackend },
      { authy: fakeAuthy, fetcher: platform.fetcher, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await routeOnlyToLocalOrigin(context, server.address().port);
    await context.addCookies([cookie]);
    await page.goto(editor);
    const danish = page.getByRole('group', { name: 'Dansk' }).getByLabel('Overskrift');
    const english = page.getByRole('group', { name: 'English' }).getByLabel('Overskrift');
    await danish.fill('Kun dansk kladde');
    await english.fill('Private English draft');
    await page.getByRole('button', { name: 'Gem og se kladde' }).click();
    await expect(page.getByRole('status')).toHaveText('Kladden er gemt. Intet er udgivet.');
    await expect(page.getByRole('button', { name: /udgiv|publish/i })).toHaveCount(0);
    fresh = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
    await routeOnlyToLocalOrigin(fresh, server.address().port);
    await fresh.addCookies([cookie]);
    const reopened = await fresh.newPage();
    await reopened.goto(editor);
    await expect(reopened.getByRole('group', { name: 'Dansk' }).getByLabel('Overskrift')).toHaveValue('Kun dansk kladde');
    await expect(reopened.getByRole('group', { name: 'English' }).getByLabel('Overskrift')).toHaveValue('Private English draft');
    expect(platform.calls.filter(call => call.operation === 'draft')).toHaveLength(1);
    expect(platform.calls.some(call => call.operation === 'publish')).toBe(false);
  } finally {
    await fresh?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(temp, { recursive: true, force: true });
  }
});
