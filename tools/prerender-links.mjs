import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse, parseFragment, serialize } from 'parse5';
import { checkGraph, renderRelatedLinks, linksOn, escapeHtml } from '../js/linking.js';
import { readSocialAccounts, renderSocialLinks } from './social-links.mjs';

function markLinkFields(html, prefix, items, compact) {
  const fragment = parseFragment(html);
  let linkIndex = 0;
  function visit(node, linkId) {
    if (node.tagName === 'a') linkId = items[linkIndex++].place.id;
    const className = node.attrs?.find(attr => attr.name === 'class')?.value;
    const field = node.tagName === 'h2' ? 'heading'
      : compact && node.tagName === 'a' || className === 'related-link-title' ? linkId + '-label'
      : className === 'related-link-summary' ? linkId + '-summary' : null;
    if (field) node.attrs.push({ name: 'data-cms-field', value: prefix + '-' + field });
    for (const child of node.childNodes ?? []) visit(child, linkId);
  }
  visit(fragment);
  return serialize(fragment);
}

// Render from the same catalogue and renderer as the editor and browser. Link
// cards must already be in the first HTML response, including without scripts.
// Social profile icons come from data/social-links.json and fill data-social-links slots.
export function renderLinkSlots(source, graph, socialAccounts = []) {
  const updates = [];
  function visit(node) {
    const attributes = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    // Keep an individual CTA's markup and wording, and take its address from the catalogue.
    if (attributes['data-link-to'] !== undefined) {
      const place = graph.places.find(item => item.id === attributes['data-link-to']);
      if (!place || node.tagName !== 'a') throw new Error(`Invalid link destination: ${attributes['data-link-to']}`);
      const { href, 'data-link-to': destination } = node.sourceCodeLocation.attrs;
      const html = `href="${escapeHtml(place.href)}"`;
      updates.push(href
        ? { start: href.startOffset, end: href.endOffset, html }
        : { start: destination.endOffset, end: destination.endOffset, html: ' ' + html });
    }
    if (attributes['data-social-links'] !== undefined) {
      const { startTag, endTag } = node.sourceCodeLocation ?? {};
      if (!startTag || !endTag) throw new Error('Social link slot needs a closing tag');
      updates.push({ start: startTag.endOffset, end: endTag.startOffset, html: renderSocialLinks(socialAccounts) });
      return;
    }
    const compact = attributes['data-link-list-from'] !== undefined;
    const from = compact ? attributes['data-link-list-from'] : attributes['data-related-from'];
    if (from !== undefined) {
      if (!graph.places.some(place => place.id === from)) throw new Error(`Unknown related-link source: ${from}`);
      const { startTag, endTag } = node.sourceCodeLocation ?? {};
      if (!startTag || !endTag) throw new Error(`Related-link slot needs a closing tag: ${from}`);
      const heading = attributes['data-link-list-heading'] ?? 'Use cases';
      const html = compact
        ? (heading ? `<h2>${escapeHtml(heading)}</h2>` : '') + linksOn(graph, from).map(({ link, place }) => `<a href="${escapeHtml(place.href)}">${escapeHtml(link.label ?? place.title)}</a>`).join('')
        : renderRelatedLinks(graph, from, { heading: attributes['data-related-heading'] });
      const fieldPrefix = attributes['data-cms-links'];
      updates.push({
        start: startTag.endOffset, end: endTag.startOffset,
        html: fieldPrefix ? markLinkFields(html, fieldPrefix, linksOn(graph, from), compact) : html,
      });
      return;
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(parse(source, { sourceCodeLocationInfo: true }));
  for (const update of updates.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, update.start) + update.html + source.slice(update.end);
  }
  return source;
}

export async function publicLinkUpdates(root, graph) {
  const checked = checkGraph(graph);
  if (!checked.ok) throw new Error(checked.errors[0]);
  const directory = resolve(root instanceof URL ? fileURLToPath(root) : root);
  // The recovery page stays out of the sitemap but shares the public catalogue.
  const files = new Set([
    resolve(directory, 'tools/roadmap-report-template.html'),
    resolve(directory, '404.html'),
  ]);
  // Demo snapshots also carry the shared footer, even when absent from the catalogue.
  const demos = await readdir(resolve(directory, 'demo'), { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const demo of demos) if (demo.isDirectory()) files.add(resolve(directory, 'demo', demo.name, 'index.html'));
  const { sitemapPages = [] } = JSON.parse(await readFile(resolve(directory, 'data/links.json'), 'utf8'));
  for (const href of [...checked.graph.places.map(place => place.href), ...sitemapPages]) {
    if (!href.startsWith('/') || href.startsWith('//')) continue;
    const path = new URL(href, 'https://mrsoftware.dk').pathname;
    // Danish pages are generated from their complete English source after this step.
    if (path.startsWith('/da/')) continue;
    if (path.endsWith('/')) files.add(resolve(directory, `.${path}`, 'index.html'));
  }
  const socialAccounts = await readSocialAccounts(directory);
  const updates = [];
  for (const file of files) {
    let source;
    try { source = await readFile(file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const html = renderLinkSlots(source, checked.graph, socialAccounts);
    if (html !== source) updates.push({ file, html });
  }
  return updates;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('..', import.meta.url);
  const { sitemapPages, ...graph } = JSON.parse(await readFile(new URL('../data/links.json', import.meta.url), 'utf8'));
  const updates = await publicLinkUpdates(root, graph);
  for (const { file, html } of updates) await writeFile(file, html);
  console.log(`Updated related links in ${updates.length} public HTML files.`);
}
