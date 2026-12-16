#!/usr/bin/env node
// Records the homepage hero film (tools/world-map-film, React + deck.gl) frame
// by frame in headless Chromium, encodes a seamless looping MP4 and two WebP
// posters into assets/hero/editorial, and points index.html at them.
//
//   npm run film:world-map
//
// The public site plays only these files: it never loads React or deck.gl.
// Frame 0 is both the wide poster and the first video frame, so the swap from
// poster to film does not jump. The budgets match tests/hero-media.test.mjs.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const repo = fileURLToPath(new URL('..', import.meta.url));
const editorial = join(repo, 'assets/hero/editorial');
export const FPS = 60;
const NAME = 'home-map';
export const BUDGET = { mp4: 4_000_000, wide: 240_000, compact: 48_000 };
export const CRF_VALUES = [18, 20, 22, 24];
export const POSTER_QUALITIES = [0.96, 0.94, 0.92, 0.9, 0.88];

// The film is shown at about 600 CSS pixels wide on desktop. Retina capture
// keeps small labels and thin routes crisp; phones get a high-DPR still only.
export const VARIANTS = {
  wide: { viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 }, // 1280 x 800
  compact: { viewport: { width: 384, height: 288 }, deviceScaleFactor: 3 }, // 1152 x 864
};

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => (code === 0 ? resolve() : reject(new Error(`${command} exited ${code}: ${stderr.slice(-600)}`))));
  });
}

const fingerprint = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

// One frame at a time; a frame that never draws stops the run instead of hanging it.
function drawFrame(page, time) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Frame at ${time} s did not draw within 20 s.`)), 20_000);
  });
  return Promise.race([page.evaluate(t => window.renderFilmFrame(t), time), timeout]).finally(() => clearTimeout(timer));
}

async function openFilm(browser, url, variant) {
  const page = await browser.newPage(VARIANTS[variant]);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  await page.goto(`${url}?capture&variant=${variant}`);
  await page.waitForFunction(() => typeof window.renderFilmFrame === 'function', null, { timeout: 60_000 });
  // Let the font atlas and land tessellation settle before the first real frame.
  for (const time of [0.5, 0, 0]) await drawFrame(page, time);
  await page.waitForTimeout(800);
  await drawFrame(page, 0);
  if (errors.length) throw new Error(`The film page failed: ${errors.join('; ')}`);
  return page;
}

async function toWebp(page, png, budget) {
  for (const quality of POSTER_QUALITIES) {
    const base64 = await page.evaluate(async ({ source, q }) => {
      const blob = await (await fetch(`data:image/png;base64,${source}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const webp = await canvas.convertToBlob({ type: 'image/webp', quality: q });
      const bytes = new Uint8Array(await webp.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }, { source: png.toString('base64'), q: quality });
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Chromium did not encode WebP.');
    if (bytes.length <= budget) return bytes;
  }
  throw new Error(`The poster does not fit in ${budget} bytes.`);
}

async function encodeVideo(frames, work) {
  const output = join(work, 'film.mp4');
  for (const crf of CRF_VALUES) {
    await run('ffmpeg', [
      '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.png'),
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', String(crf),
      '-g', String(FPS * 4), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-movflags', '+faststart', '-an', output,
    ]);
    const bytes = await readFile(output);
    if (bytes.length <= BUDGET.mp4) return { bytes, crf };
  }
  throw new Error(`The film does not fit in ${BUDGET.mp4} bytes.`);
}

// Writes the new files and points every public consumer at them before removing
// the old ones. Both HTML updates are computed before either page is written, so
// an outdated demo centre cannot leave the homepage naming a deleted asset.
export async function replaceAssets(files, {
  directory = editorial,
  indexPath = join(repo, 'index.html'),
  demoPath = join(repo, 'demo/index.html'),
} = {}) {
  const pattern = new RegExp(`^${NAME}(?:-wide|-compact)?\\.[a-f0-9]{12}\\.(?:mp4|webp)$`);
  const old = (await readdir(directory)).filter(name => pattern.test(name));
  const written = {};
  try {
    for (const [key, { base, extension, bytes }] of Object.entries(files)) {
      const name = `${base}.${fingerprint(bytes)}.${extension}`;
      await writeFile(join(directory, name), bytes);
      written[key] = name;
    }
    const homepage = await pointHomepageAt(await readFile(indexPath, 'utf8'), written);
    const demo = demoPath ? await pointDemoAt(await readFile(demoPath, 'utf8'), written) : null;
    await writeFile(indexPath, homepage);
    if (demoPath) await writeFile(demoPath, demo);
  } catch (error) {
    for (const name of Object.values(written)) if (!old.includes(name)) await rm(join(directory, name), { force: true });
    throw error;
  }
  const kept = new Set(Object.values(written));
  for (const name of old) if (!kept.has(name)) await unlink(join(directory, name));
  return written;
}

export async function pointHomepageAt(html, written) {
  const swap = (text, base, extension, name) => {
    const pattern = new RegExp(`/assets/hero/editorial/${base}\\.[a-f0-9]{12}\\.${extension}`, 'g');
    if (!pattern.test(text)) throw new Error(`index.html does not reference ${base}.*.${extension}`);
    return text.replace(pattern, `/assets/hero/editorial/${name}`);
  };
  const resize = (text, base, variant) => {
    const { viewport, deviceScaleFactor } = VARIANTS[variant];
    const width = viewport.width * deviceScaleFactor;
    const height = viewport.height * deviceScaleFactor;
    const pattern = new RegExp(`(${base}\\.[a-f0-9]{12}\\.webp"[^>]*?\\swidth=")\\d+(" height=")\\d+`);
    if (!pattern.test(text)) throw new Error(`index.html has no width and height for ${base}.*.webp`);
    return text.replace(pattern, `$1${width}$2${height}`);
  };
  let next = swap(html, NAME, 'mp4', written.video);
  next = swap(next, `${NAME}-wide`, 'webp', written.wide);
  next = swap(next, `${NAME}-compact`, 'webp', written.compact);
  next = resize(next, `${NAME}-wide`, 'wide');
  return resize(next, `${NAME}-compact`, 'compact');
}

export async function pointDemoAt(html, written) {
  const base = `${NAME}-compact`;
  const pattern = new RegExp(`/assets/hero/editorial/${base}\\.[a-f0-9]{12}\\.webp`, 'g');
  if (!pattern.test(html)) throw new Error(`demo/index.html does not reference ${base}.*.webp`);
  const next = html.replace(pattern, `/assets/hero/editorial/${written.compact}`);
  const { viewport, deviceScaleFactor } = VARIANTS.compact;
  const dimensions = new RegExp(`(${base}\\.[a-f0-9]{12}\\.webp"[^>]*?\\swidth=")\\d+(" height=")\\d+`);
  if (!dimensions.test(next)) throw new Error(`demo/index.html has no width and height for ${base}.*.webp`);
  return next.replace(dimensions, `$1${viewport.width * deviceScaleFactor}$2${viewport.height * deviceScaleFactor}`);
}

async function main() {
  const loop = Number(process.env.FILM_SECONDS ?? 12);
  const work = await mkdtemp(join(tmpdir(), 'world-map-film-'));
  const frames = join(work, 'frames');
  await mkdir(frames);
  const server = await createServer({
    configFile: join(repo, 'tools/world-map-film/vite.config.mjs'),
    server: { port: 0, strictPort: false },
  });
  // Same browser as the browser tests (playwright.config.mjs): installed Chrome, or UX_CHROME.
  const browser = await chromium.launch(process.env.UX_CHROME ? { executablePath: process.env.UX_CHROME } : { channel: 'chrome' });
  try {
    await server.listen();
    const url = server.resolvedUrls.local[0];
    const film = await openFilm(browser, url, 'wide');
    const seconds = await film.evaluate(() => window.filmLoop);
    if (seconds !== loop) throw new Error(`The film loops every ${seconds} s, expected ${loop} s.`);
    const total = seconds * FPS;
    let first;
    for (let frame = 0; frame < total; frame += 1) {
      await drawFrame(film, frame / FPS);
      const png = await film.screenshot({ type: 'png' });
      if (frame === 0) first = png;
      await writeFile(join(frames, `${String(frame).padStart(4, '0')}.png`), png);
      if (frame % FPS === 0) process.stdout.write(`frame ${frame}/${total}\r`);
    }
    const compactPage = await openFilm(browser, url, 'compact');
    const compactPng = await compactPage.screenshot({ type: 'png' });
    const encoder = await browser.newPage();
    const wide = await toWebp(encoder, first, BUDGET.wide);
    const compact = await toWebp(encoder, compactPng, BUDGET.compact);
    const { bytes: video, crf } = await encodeVideo(frames, work);
    const written = await replaceAssets({
      video: { base: NAME, extension: 'mp4', bytes: video },
      wide: { base: `${NAME}-wide`, extension: 'webp', bytes: wide },
      compact: { base: `${NAME}-compact`, extension: 'webp', bytes: compact },
    });
    console.log(`Recorded ${total} frames at ${FPS} fps (crf ${crf}).`);
    for (const [key, name] of Object.entries(written)) {
      const { length } = await readFile(join(editorial, name));
      console.log(`  ${key.padEnd(8)} ${name}  ${(length / 1000).toFixed(1)} kB`);
    }
    console.log('Run npm run build:locales to copy the new names to the Danish homepage.');
  } finally {
    await browser.close();
    await server.close();
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exit(1);
  });
}
