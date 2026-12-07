import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULTS = {
  homepageCta: {
    eyebrow: 'Get started',
    heading: 'Tell us where the work gets stuck.',
    lead: 'Write a few lines about the workflow. We reply by email and tell you whether software is the right fix.',
    primaryLabel: 'Request a walkthrough',
    primaryHref: '/contact/#book-demo',
    secondaryLabel: 'Email us',
    secondaryHref: 'mailto:wp@mrsoftware.dk?subject=Conversation%20about%20software%20and%20workflows',
  },
};

export function mergeHomepageCta(data) {
  const src = data?.homepageCta ?? {};
  return { ...DEFAULTS.homepageCta, ...src };
}

export function renderHomepageCtaBlock(cta) {
  for (const field of ['primaryHref', 'secondaryHref']) {
    const href = cta[field];
    if (typeof href !== 'string' || !href.trim() || /[\u0000-\u001f\u007f]/.test(href)) {
      throw new Error('Use a page link, https, http, mailto or tel URL for each button.');
    }
    const url = new URL(href, 'https://mrsoftware.dk');
    if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) {
      throw new Error('Use a page link, https, http, mailto or tel URL for each button.');
    }
  }
  return `<section class="section band-rose" id="contact" aria-labelledby="contact-heading">
      <div class="page-width" data-reveal>
        <span class="section-anchor" id="get-started-cta" aria-hidden="true"></span>
        <p class="eyebrow" data-cms-field="contact-kicker">${escapeHtml(cta.eyebrow)}</p>
        <h2 class="heading" data-cms-field="contact-heading" id="contact-heading">${escapeHtml(cta.heading)}</h2>
        <p class="lead" data-cms-field="contact-intro">${escapeHtml(cta.lead)}</p>
        <div class="hero-actions contact-actions" style="margin-top: var(--s4);">
          <a class="button button-primary" href="${escapeAttr(cta.primaryHref)}" data-cms-field="contact-primary-link">${escapeHtml(cta.primaryLabel)}</a>
          <a class="button button-secondary" data-variant="outline" href="${escapeAttr(cta.secondaryHref)}" data-cms-field="contact-secondary-link">${escapeHtml(cta.secondaryLabel)}</a>
        </div>
      </div>
    </section>`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeAttr(str) {
  // Keep simple: escape quotes and ampersands for hrefs we control; also basic safety.
  return String(str).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

const CTA_START = '<!-- CTA:homepage:start -->';
const CTA_END = '<!-- CTA:homepage:end -->';

export function applyHomepageCtaHtml(html, cta) {
  const block = `${CTA_START}\n${renderHomepageCtaBlock(cta)}\n    ${CTA_END}`;
  const re = new RegExp(`${escapeRegExp(CTA_START)}[\\s\\S]*?${escapeRegExp(CTA_END)}`, 'm');
  if (!re.test(html)) {
    throw new Error('Homepage CTA markers not found in index.html. Add <!-- CTA:homepage:start --> and <!-- CTA:homepage:end --> around the CTA section.');
  }
  return html.replace(re, () => block);
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\\]\\]/g, '\\$&');
}

export async function readSiteContent(root) {
  const file = resolve(root instanceof URL ? fileURLToPath(root) : root, 'data/site-content.json');
  try {
    const raw = await readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    if (e.code === 'ENOENT') return { homepageCta: { ...DEFAULTS.homepageCta } };
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('..', import.meta.url);
  const data = await readSiteContent(root);
  const cta = mergeHomepageCta(data);
  const indexPath = resolve(fileURLToPath(root), 'index.html');
  const html = await readFile(indexPath, 'utf8');
  const next = applyHomepageCtaHtml(html, cta);
  if (next !== html) {
    await writeFile(indexPath, next);
    console.log('Updated homepage CTA from data/site-content.json');
  } else {
    console.log('Homepage CTA already up to date.');
  }
}
