
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { publicSources } from '../tools/build-locales.mjs';
import { pageAddress } from '../tools/locales.mjs';
import { publicCommercialEntry } from '../website-entry.mjs';

const root = new URL('../', import.meta.url);
const origin = 'https://mrsoftware.dk';
function nodes(node) {
  return [node, ...(node.childNodes ?? []).flatMap(nodes)];
}
const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
const inspect = source => {
  const elements = nodes(parse(source));
  return {
    anchors: new Set(elements.flatMap(node => [attr(node, 'id'), node.tagName === 'a' ? attr(node, 'name') : undefined]).filter(Boolean)),
    links: elements.filter(node => node.tagName === 'a').map(node => attr(node, 'href')).filter(Boolean),
    company: elements.filter(node => attr(node, 'data-link-list-from') === 'company-footer').flatMap(node => nodes(node).filter(child => child.tagName === 'a').map(child => attr(child, 'href'))),
  };
};

test('both public languages preserve internal link and fragment destinations', async () => {
  const sources = await publicSources(fileURLToPath(root));
  const pages = new Map();
  for (const source of sources) for (const file of [source, 'da/' + source]) {
    const html = await readFile(new URL(file, root), 'utf8');
    pages.set(pageAddress(file), inspect(html));
  }
  const failures = [];
  const checkedFiles = new Map();
  for (const [page, { links, company }] of pages) {
    // The full report export is a standalone document, not the site wrapper.
    if (!page.endsWith('/roadmap/report/roadmap.html')) {
      const expected = page.startsWith('/da/') ? '/da/#who' : '/#who';
      assert.ok(company.includes(expected), 'Missing team link: ' + page);
    }
    for (const href of links) {
      const url = new URL(href, origin + page);
      if (url.origin !== origin || publicCommercialEntry(new Request(url))) continue;
      const target = pages.get(url.pathname);
      if (target) {
        if (url.hash && !target.anchors.has(decodeURIComponent(url.hash.slice(1)))) failures.push(page + ' -> ' + href);
      } else {
        const path = url.pathname;
        if (!checkedFiles.has(path)) {
          checkedFiles.set(path, await stat(new URL('.' + path, root)).then(s => s.isFile()).catch(() => false));
        }
        if (!checkedFiles.get(path)) failures.push(page + ' -> ' + href);
      }
    }
  }
  assert.deepEqual(failures, []);
});
