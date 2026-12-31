import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxExportBytes, readSearchConsolePages } from '../commercial/src/scripts/sales/seo-baseline.mjs';

const workslip = 'https://mrsoftware.dk/da/products/workslip/';
const roady = 'https://mrsoftware.dk/da/products/roady/';
const heading = 'Top pages,Clicks,Impressions,CTR,Position';

test('SEO baseline uses only exact canonical URLs and distinguishes real zero from a missing row', () => {
  const csv = '\uFEFF' + heading + '\r\n"' + workslip + '",0,15,0%,9.0\r\nhttps://mrsoftware.dk/da/products/roady/?ref=wrong,7,90,8%,4\r\n';
  assert.deepEqual([...readSearchConsolePages(csv, [workslip, roady])], [[workslip, { clicks: 0, impressions: 15, ctr: 0, position: 9 }]]);
});

test('SEO baseline keeps click rate and position unknown when the export does not state them', () => {
  const read = csv => readSearchConsolePages(csv, [workslip]).get(workslip);
  assert.deepEqual(read(heading + '\n' + workslip + ',3,40,7.5%,12.34'), { clicks: 3, impressions: 40, ctr: 7.5, position: 12.34 });
  assert.deepEqual(read('Top pages,Clicks,Impressions\n' + workslip + ',3,40'), { clicks: 3, impressions: 40, ctr: null, position: null });
  assert.deepEqual(read(heading + '\n' + workslip + ',3,40,"7,5 %",0'), { clicks: 3, impressions: 40, ctr: null, position: null });
  assert.deepEqual(read(heading + '\n' + workslip + ',3,40,101%,1e3'), { clicks: 3, impressions: 40, ctr: null, position: null });
});

test('SEO baseline rejects invalid fields, duplicate rows and oversized input', () => {
  for (const csv of [
    'Clicks,Impressions', heading + '\n"' + workslip, heading + '\n' + workslip + ',5,3,100%,1',
    heading + '\n' + workslip + ',=2,3,0%,1', heading + '\n' + workslip + ',2,3,0%,1\n' + workslip + ',2,3,0%,1',
    'x'.repeat(maxExportBytes + 1),
  ]) assert.throws(() => readSearchConsolePages(csv, [workslip]), /Search Console/);
});
