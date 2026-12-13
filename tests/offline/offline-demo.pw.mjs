import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test.skip(!process.env.OFFLINE_DEMO_BINARY, 'Run with the extracted native launcher in OFFLINE_DEMO_BINARY');

async function launch(port = '0') {
  const child = spawn(process.env.OFFLINE_DEMO_BINARY, ['-port', port, '-no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => { child.kill(); reject(Error('Local launcher did not start')); }, 10_000);
    const finish = (fn, value) => { clearTimeout(timeout); fn(value); };
    child.stdout.on('data', data => {
      output += data;
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) finish(resolve, match[0]);
    });
    child.stderr.on('data', data => { output += data; });
    child.once('error', error => finish(reject, error));
    child.once('exit', code => finish(reject, Error('Local launcher exited (' + code + '): ' + output)));
  });
  return { base, async stop() { if (child.exitCode === null && child.signalCode === null) { child.kill(); await once(child, 'exit'); } } };
}

function fixturePdf() {
  const stream = text => 'BT /F1 14 Tf 50 700 Td (' + text + ') Tj ET\n';
  const page = (content) => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents ' + content + ' 0 R >>';
  const body = text => '<< /Length ' + Buffer.byteLength(stream(text)) + ' >>\nstream\n' + stream(text) + 'endstream';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    page(6), page(7), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    body('The maintenance guide contains a spare parts checklist.'),
    body('The Nebula inspection code is Indigo-Orbit-784.'),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [i, value] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += (i + 1) + ' 0 obj\n' + value + '\nendobj\n';
  }
  const start = Buffer.byteLength(pdf);
  pdf += 'xref\n0 8\n0000000000 65535 f \n' + offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return Buffer.from(pdf);
}

test('download: walkthroughs work and indexes only the selected app while disconnected', async ({ page, context, request }) => {
  let app = await launch();
  const base = app.base;
  const external = [];
  context.on('request', request => { if (!request.url().startsWith(base)) external.push(request.url()); });
  try {
    await page.goto(base);
    // Verify the browser really cannot reach the internet under the dead proxy.
    const probe = await context.newPage();
    await expect(probe.goto('https://example.com/', { timeout: 5000 })).rejects.toThrow();
    await probe.close();
    external.length = 0;
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Find the answer.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    await page.getByRole('link', { name: 'Try Workslip workflow' }).click();
    await page.getByLabel('Water supply checked').check();
    await page.getByLabel('Minutes worked').fill('45');
    await page.getByRole('button', { name: 'Save time' }).click();
    await expect(page.locator('#scenario-result')).toContainText('45 minutes recorded');
    await page.reload();
    await expect(page.getByLabel('Water supply checked')).toBeChecked();
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByLabel('Water supply checked')).not.toBeChecked();

    await page.goto(base);
    await page.getByRole('link', { name: 'Try Tradey workflow' }).click();
    await page.getByRole('button', { name: 'Approve offer' }).click();
    await expect(page.locator('#scenario-result')).toContainText('Order created');
    await page.goto(base);
    await page.getByRole('link', { name: 'Try Shippy workflow' }).click();
    await expect(page.locator('[data-scenario]')).not.toHaveAttribute('inert');
    await page.getByLabel('Received by').fill('Example Receiver');
    await page.getByRole('button', { name: 'Complete delivery' }).click();
    await expect(page.locator('#scenario-result')).toContainText('Delivered to Example Receiver');

    await page.goto(base);
    await page.getByRole('button', { name: 'Try an example question' }).click();
    await expect(page.locator('#answer')).toContainText('WS-1042 Field Guide · page 2');
    await expect(page.locator('#answer')).toContainText('Storage A, shelf 3');
    const ask = async text => { await page.getByLabel('Your question').fill(text); await page.getByRole('button', { name: 'Find answer' }).click(); };
    await ask('Where is the private moon colony?');
    await expect(page.locator('#answer')).toContainText('No matching passage');
    await page.getByLabel('Choose a PDF').setInputFiles({ name: 'Nebula Guide.pdf', mimeType: 'application/pdf', buffer: fixturePdf() });
    await page.getByRole('button', { name: 'Index PDF' }).click();
    await expect(page.locator('#file-status')).toContainText('Indexed Nebula Guide.pdf');
    await ask('What is the Nebula inspection code?');
    await expect(page.locator('#answer')).toContainText('Indigo-Orbit-784');
    await expect(page.locator('#answer')).toContainText('Nebula Guide.pdf · page 2');

    await page.getByRole('button', { name: 'Ask Tradey documents' }).click();
    await ask('What is the Nebula inspection code?');
    await expect(page.locator('#answer')).toContainText('No matching passage');
    await page.getByRole('button', { name: 'Ask Workslip documents' }).click();
    await app.stop();
    app = await launch(new URL(base).port);
    await page.reload();
    await ask('What is the Nebula inspection code?');
    await expect(page.locator('#answer')).toContainText('Indigo-Orbit-784');
    await page.getByRole('button', { name: 'Remove Nebula Guide.pdf' }).click();
    await ask('What is the Nebula inspection code?');
    await expect(page.locator('#answer')).toContainText('No matching passage');
    await page.reload();
    await expect(page.locator('#documents')).not.toContainText('Nebula Guide.pdf');
    expect(external).toEqual([]);

    for (const route of ['/backoffice/', '/api/', '/pricing/', '/.git/config']) {
      expect((await request.get(base + route.slice(1))).status()).toBe(404);
    }
    expect((await request.post(base)).status()).toBe(405);
    expect((await request.get(base, { headers: { Host: 'untrusted.invalid' } })).status()).toBe(403);
  } finally { await app.stop(); }
});
