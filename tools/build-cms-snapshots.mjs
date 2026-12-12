// Pictures for the backoffice CMS page: one picture of each part of a public page
// that holds editable text, with a box around every text a person can change.
// Run `npm run build:cms-snapshots` after adding, moving or removing an editable
// text, then commit the pictures and commercial/src/data/cms-snapshots.json.
import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, readdir, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSite } from './ux-site.mjs';
import { cmsSnapshotPages, structuredFields } from '../cms/editorial-config.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const imageDir = path.join(root, 'commercial/src/assets/cms-snapshots');
const manifestFile = path.join(root, 'commercial/src/data/cms-snapshots.json');
const width = 1280;
const padding = 32;

// Runs in the page. Groups every visible editable text by the page section it sits in.
function measure({ structured, padding: pad }) {
  const visible = node => {
    if (!node || node.closest('[aria-hidden="true"], [hidden], template')) return null;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    return { x: rect.left + scrollX, y: rect.top + scrollY, w: rect.width, h: rect.height };
  };
  const sectionOf = node => node.closest('section[id], section[aria-labelledby], header, footer') ?? document.body;
  const sectionKey = element => element.id || element.getAttribute('aria-labelledby')?.replace(/-heading$/u, '') ||
    (element.tagName === 'HEADER' ? 'site-header' : element.tagName === 'FOOTER' ? 'site-footer' : 'page');
  const groups = new Map();
  const add = (element, item) => {
    const section = sectionOf(element);
    const key = sectionKey(section);
    if (!groups.has(key)) {
      const labelId = section.getAttribute('aria-labelledby');
      const heading = (labelId && document.getElementById(labelId)) || section.querySelector('h1, h2, h3');
      groups.set(key, { id: key, heading: heading?.textContent.replace(/\s+/gu, ' ').trim() ?? '', items: [] });
    }
    groups.get(key).items.push(item);
  };
  const seen = new Set();
  for (const node of document.querySelectorAll('[data-cms-field]')) {
    const id = node.dataset.cmsField;
    const box = visible(node);
    if (seen.has(id) && !box) continue;
    if (seen.has(id)) {
      // A field shown twice belongs to its first visible place, in that place's section.
      const group = [...groups.values()].find(candidate => candidate.items.some(item => item.field === id));
      const earlier = group.items.find(item => item.field === id);
      if (earlier.box) continue;
      group.items.splice(group.items.indexOf(earlier), 1);
      if (!group.items.length) groups.delete(group.id);
      add(node, { entry: null, field: id, box, top: box.y });
      continue;
    }
    seen.add(id);
    add(node, { entry: null, field: id, box, top: box?.y ?? Infinity });
  }
  for (const { entry, field, selector } of structured) {
    const node = document.querySelector(selector);
    if (!node) throw new Error('Missing ' + selector);
    const box = visible(node);
    add(node, { entry, field, box, top: box?.y ?? Infinity });
  }
  const pageWidth = document.documentElement.clientWidth;
  return [...groups.values()].map(group => {
    const boxes = group.items.map(item => item.box).filter(Boolean);
    if (!boxes.length) return { ...group, clip: null };
    const top = Math.max(0, Math.floor(Math.min(...boxes.map(box => box.y)) - pad));
    const bottom = Math.ceil(Math.max(...boxes.map(box => box.y + box.h)) + pad);
    return { ...group, clip: { x: 0, y: top, width: pageWidth, height: bottom - top } };
  }).sort((a, b) => (a.clip?.y ?? Infinity) - (b.clip?.y ?? Infinity));
}

// A box in picture pixels, cut to the picture. Text outside the picture has no box.
function inside(box, clip) {
  const left = Math.max(box.x, clip.x), top = Math.max(box.y, clip.y);
  const right = Math.min(box.x + box.w, clip.x + clip.width), bottom = Math.min(box.y + box.h, clip.y + clip.height);
  if (right - left < 8 || bottom - top < 8) return null;
  return [left - clip.x, top - clip.y, right - left, bottom - top].map(value => Math.round(value));
}

async function settle(page) {
  // Scroll through once so lazy pictures load and reveal effects run.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 600) {
    await page.evaluate(top => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: `
    *, *::before, *::after { animation: none !important; transition: none !important; }
    [data-reveal] { opacity: 1 !important; transform: none !important; }
    video { visibility: hidden; }
  ` });
  await page.waitForTimeout(200);
}

async function captureSnapshots(directory) {
  const manifest = { width, pages: [] };
  let site;
  let browser;
  try {
    site = await startSite();
    browser = await chromium.launch({ channel: 'chrome' });
    for (const config of cmsSnapshotPages) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const page = await context.newPage();
      // Keep the server-rendered related links: they carry the CMS field marks.
      await page.route('**/js/related.js', route => route.fulfill({ body: '', contentType: 'text/javascript' }));
      const base = new URL(site.base);
      base.hostname = '127.0.0.1';
      await page.goto(new URL(config.paths.en, base).href, { waitUntil: 'load' });
      await settle(page);
      const structured = structuredFields.filter(field => config.entries.includes(field.entry));
      const groups = await page.evaluate(measure, { structured, padding });
      const sections = [];
      for (const group of groups) {
        const image = group.clip ? `${config.id}-${group.id}.jpg` : null;
        if (image) {
          const bytes = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: true, clip: group.clip, animations: 'disabled' });
          await writeFile(path.join(directory, image), bytes);
        }
        sections.push({
          id: group.id, heading: group.heading, image,
          width: group.clip?.width ?? null, height: group.clip?.height ?? null,
          // Reading order: rows from the top, then left to right.
          items: group.items.sort((a, b) => Math.round(a.top / 24) - Math.round(b.top / 24) || (a.box?.x ?? 0) - (b.box?.x ?? 0))
            .map(({ entry, field, box }) => ({ entry: entry ?? config.entry, field, box: box && inside(box, group.clip) })),
        });
      }
      manifest.pages.push({ id: config.id, sections });
      await context.close();
    }
  } finally {
    try {
      await browser?.close();
    } finally {
      await site?.close();
    }
  }
  return manifest;
}

async function publishSnapshots(staging, images, manifest) {
  // Serialize the short publish phase so two builds cannot mix their outputs.
  const lock = path.join(path.dirname(imageDir), '.cms-snapshots-publish');
  const backup = staging + '-previous-images';
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`CMS snapshots are locked by ${lock}. Wait for the publisher to finish. If it was interrupted, check for a previous-images backup beside the lock before removing it.`, { cause: error });
  }
  try {
    let hadImages = false;
    try {
      await rename(imageDir, backup);
      hadImages = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    let installedImages = false;
    try {
      await rename(images, imageDir);
      installedImages = true;
      await rename(manifest, manifestFile);
    } catch (error) {
      const rollbackErrors = [];
      if (installedImages) await rm(imageDir, { recursive: true, force: true }).catch(failure => rollbackErrors.push(failure));
      if (hadImages) await rename(backup, imageDir).catch(failure => rollbackErrors.push(failure));
      if (rollbackErrors.length) {
        const message = hadImages
          ? `Could not roll back the CMS snapshot publish. Check the previous pictures at ${backup}.`
          : 'Could not remove the incomplete CMS snapshot publish.';
        throw new AggregateError([error, ...rollbackErrors], message);
      }
      throw error;
    }
    if (hadImages) {
      await rm(backup, { recursive: true }).catch(error => {
        console.warn(`CMS snapshots were written, but the previous pictures remain at ${backup}: ${error.message}`);
      });
    }
  } finally {
    await rmdir(lock).catch(error => console.warn(`Could not remove the CMS snapshot publish lock at ${lock}: ${error.message}`));
  }
}

export async function buildCmsSnapshots() {
  const staging = await mkdtemp(path.join(path.dirname(imageDir), '.cms-snapshots-'));
  const images = path.join(staging, 'images');
  const nextManifest = path.join(staging, 'manifest.json');
  try {
    await mkdir(images);
    const manifest = await captureSnapshots(images);
    const names = await readdir(images);
    await writeFile(nextManifest, JSON.stringify(manifest, null, 2) + '\n');
    await publishSnapshots(staging, images, nextManifest);
    return { manifest, images: names };
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(error => {
      console.warn(`Could not remove the temporary CMS snapshots at ${staging}: ${error.message}`);
    });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { manifest, images } = await buildCmsSnapshots();
  for (const page of manifest.pages) {
    console.log(page.id, page.sections.map(section => `${section.id}(${section.items.length})`).join(' '));
  }
  console.log(`${images.length} pictures written.`);
}
