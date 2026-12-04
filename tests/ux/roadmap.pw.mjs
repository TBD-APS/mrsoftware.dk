import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { renderRoadmap } from '../../tools/sync-public-roadmap.mjs';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const template = await readFile(new URL('../../roadmap/index.html', import.meta.url), 'utf8');
const fixtures = [
  { id: 'boney-crm', source: { path: 'docs/crm.md', stage: 'developed' }, title: 'Company and contact directory', summary: 'Find and manage companies and contacts.' },
  { id: 'terminal-visits', source: { issue: 'SAS-2' }, title: 'Terminal visits', summary: 'Follow each vehicle from arrival to departure.' },
  { id: 'carbon-reports', source: { issue: 'SAS-3' }, title: 'Carbon reports', summary: 'See the emissions data behind your shipments.' },
];
const roadmapHtml = renderRoadmap(template, [
  { id: 'boney', name: 'Boney', features: fixtures.slice(0, 1) },
  { id: 'roady', name: 'Roady', features: fixtures.slice(1) },
], new Map([
  ['SAS-2', { archivedAt: null, state: { type: 'started' } }],
  ['SAS-3', { archivedAt: null, state: { type: 'backlog' } }],
]));

// Open the roadmap in one click (two from the phone menu), scan package
// counts and jump straight to either package without opening a new screen.
test('find the package overview, compare counts and jump to the feature list', async ({ page, context, isMobile }, info) => {
  const app = await startSite({ roadmapHtml });
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk'));
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
    await page.locator('#main-nav').getByRole('link', { name: 'Roadmap' }).click();
    await expect(page).toHaveURL(/\/roadmap\/$/);
    const title = page.getByRole('heading', { name: 'See what is built and what comes next.', level: 1, exact: true });
    await expect(title).toBeVisible();
    const packages = page.getByRole('navigation', { name: 'Packages' });
    await expect(page.locator('.roadmap-feature-details[open]')).toHaveCount(0);
    await expect(packages.getByRole('link', { name: /Boney/ })).toContainText('1 developed · 0 in the pipeline');
    const roadyLink = packages.getByRole('link', { name: /Roady/ });
    await expect(roadyLink).toContainText('0 developed · 2 in the pipeline');
    expect(await packages.evaluate(nav => {
      const showcase = document.getElementById('greeny-showcase');
      return Boolean(showcase && (nav.compareDocumentPosition(showcase) & Node.DOCUMENT_POSITION_FOLLOWING));
    })).toBe(true);
    await roadyLink.scrollIntoViewIfNeeded();
    await roadyLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#package-roady$/);
    const roady = page.getByRole('region', { name: 'Roady' });
    await expect(roady.getByRole('heading', { name: 'Roady' })).toBeInViewport();
    await expect(roady.getByRole('heading', { name: 'Terminal visits' })).toBeVisible();
    await expect(roady.getByText('In development', { exact: true })).toBeVisible();
    await expect(roady.getByText('Planned', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await title.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('roadmap.png'), fullPage: true });
  } finally { await app.close(); }
});

test('open and reload a shared link to a feature without navigation steps', async ({ page, context }) => {
  const app = await startSite({ roadmapHtml });
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'roadmap/#terminal-visits');
    const feature = page.getByRole('heading', { name: 'Terminal visits' });
    await expect(feature).toBeInViewport();
    await page.reload();
    await expect(feature).toBeInViewport();
  } finally { await app.close(); }
});

test('find reusable Boney modules and the products that use them', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + 'roadmap/');
    const packages = page.getByRole('navigation', { name: 'Packages' });
    await expect(packages.getByRole('link')).toHaveCount(8);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.getByRole('link', { name: 'See what our products share', exact: true }).click();
    await expect(page).toHaveURL(/#boney-modules$/);
    const showcase = page.getByRole('region', { name: 'Building blocks shared by several products', exact: true });
    await expect(showcase.getByRole('heading', { level: 2 })).toBeInViewport();
    const outlook = showcase.getByText('Boney.Comms.Outlook', { exact: true });
    await expect(outlook).toBeHidden();
    await showcase.getByText('Explore the shared modules', { exact: true }).click();
    await expect(outlook).toBeVisible();
    const productLinks = showcase.getByRole('link', { name: /^(Tradey|MR SAAS’y|Roady)$/ });
    await expect(productLinks).toHaveText(['Tradey', 'Roady', 'MR SAAS’y']);
    await productLinks.filter({ hasText: 'MR SAAS’y' }).click();
    await expect(page).toHaveURL(/#package-mr-saassy$/);
    await expect(page.getByRole('heading', { level: 2, name: 'MR SAAS’y' })).toBeInViewport();
    await page.goBack();
    await showcase.getByRole('link', { name: 'Try the Excel and Outlook examples' }).click();
    await expect(page.getByRole('heading', { name: 'Try two everyday integrations.' })).toBeInViewport();
  } finally { await app.close(); }
});

test('open a Danish shared feature link, reload it and return to the overview', async ({ page, context }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base);
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    await page.goto(base + 'da/roadmap/#container-tracking');
    const feature = page.locator('#container-tracking');
    await expect(feature).toBeInViewport();
    await expect(feature.locator('.roadmap-stage')).toHaveText('Udviklet');
    await expect(feature.locator('xpath=ancestor::details')).toHaveAttribute('open', '');
    await page.reload();
    await expect(feature).toBeInViewport();
    await page.goto(base + 'da/roadmap/');
    await expect(page.locator('.roadmap-feature-details[open]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Se, hvad der er bygget, og hvad der kommer.' })).toBeVisible();
  } finally { await app.close(); }
});

test.describe('Progressive detail without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  for (const [locale, summary] of [['', 'Explore features'], ['da/', 'Se funktionerne']]) {
    test(`${locale || 'English'}: explore a package using the keyboard`, async ({ page, context }) => {
      const app = await startSite();
      try {
        await prepareContext(context, app.base);
        await page.goto(app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk') + locale + 'roadmap/');
        const boney = page.getByRole('region', { name: 'Boney', exact: true });
        const feature = boney.locator('#boney-crm');
        await expect(feature).toBeHidden();
        const toggle = boney.locator('summary').filter({ hasText: summary });
        await toggle.focus();
        await page.keyboard.press('Enter');
        await expect(feature).toBeVisible();
        await page.keyboard.press('Enter');
        await expect(feature).toBeHidden();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      } finally { await app.close(); }
    });
  }
});
