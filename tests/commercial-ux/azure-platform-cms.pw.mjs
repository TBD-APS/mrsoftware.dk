import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAzurePlatformCmsOrigin } from '../../tools/azure-platform-cms-origin.mjs';
import { packageAzurePlatformCms } from '../../tools/package-azure-platform-cms.mjs';
import { fakeAuthy, fixtureOwner, platformFixture, settings } from '../helpers/platform-cms-fixture.mjs';

const origin = 'https://cms.mrsoftware.dk';
const privateBackend = 'https://ca-platform-cms-prod.fixture1.swedencentral.azurecontainerapps.io';
const editor = origin + '/backoffice/cms/platform/';
const cookie = { name: '__Host-mr-platform-cms', value: 'cms-fixture-token', url: origin, secure: true, httpOnly: true };

async function routeOnlyToLocalOrigin(context, port) {
  await context.route('**/*', async route => {
    const browserRequest = route.request();
    const url = new URL(browserRequest.url());
    if (url.origin !== origin) return route.abort();
    const response = await route.fetch({
      url: 'http://127.0.0.1:' + port + url.pathname + url.search,
      headers: { ...await browserRequest.allHeaders(), host: url.host },
      maxRedirects: 0,
    });
    try {
      // Preserve the API response rather than dropping repeated response fields.
      // Raw Authy redirects and separate cookies are also verified in the Node origin test.
      await route.fulfill({ response });
    } finally { await response.dispose(); }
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
      { authy: fakeAuthy, ownerSubject: fixtureOwner, fetcher: platform.fetcher, backendFingerprint: createHash('sha256').update(privateBackend).digest('hex') });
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
    try { await fresh?.close(); }
    finally {
      try {
        if (server) await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
          server.closeAllConnections();
        });
      } finally { await rm(temp, { recursive: true, force: true }); }
    }
  }
});
