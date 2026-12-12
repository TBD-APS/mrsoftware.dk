import assert from 'node:assert/strict';
import test from 'node:test';
const {
  BUDGET,
  CRF_VALUES,
  FPS,
  POSTER_QUALITIES,
  VARIANTS,
  pointHomepageAt,
} = await import('../tools/record-world-map-film.mjs');

test('the homepage hero records smooth retina media with gentle compression', () => {
  assert.equal(FPS, 60);
  assert.equal(VARIANTS.wide.deviceScaleFactor, 2);
  assert.equal(VARIANTS.compact.deviceScaleFactor, 3);
  assert.equal(VARIANTS.wide.viewport.width * VARIANTS.wide.deviceScaleFactor, 1280);
  assert.equal(VARIANTS.wide.viewport.height * VARIANTS.wide.deviceScaleFactor, 800);
  assert.equal(VARIANTS.compact.viewport.width * VARIANTS.compact.deviceScaleFactor, 1152);
  assert.equal(VARIANTS.compact.viewport.height * VARIANTS.compact.deviceScaleFactor, 864);
  assert.equal(BUDGET.mp4, 4_000_000);
  assert.equal(BUDGET.wide, 240_000);
  assert.ok(BUDGET.compact >= 43_000 && BUDGET.compact <= 48_000);
  assert.ok(CRF_VALUES[0] <= 18);
  assert.ok(POSTER_QUALITIES[0] >= 0.95);
});

test('the recorder writes the new intrinsic poster dimensions', async () => {
  const before = `
    <source media="(max-width: 760px)" srcset="/assets/hero/editorial/home-map-compact.111111111111.webp" width="768" height="576">
    <img src="/assets/hero/editorial/home-map-wide.222222222222.webp" width="1120" height="700" alt="Map">
    <figure data-hero-loop="/assets/hero/editorial/home-map.000000000000.mp4"></figure>`;
  const after = await pointHomepageAt(before, {
    video: 'home-map.aaaaaaaaaaaa.mp4',
    wide: 'home-map-wide.bbbbbbbbbbbb.webp',
    compact: 'home-map-compact.cccccccccccc.webp',
  });
  assert.match(after, /home-map-compact\.cccccccccccc\.webp" width="1152" height="864"/);
  assert.match(after, /home-map-wide\.bbbbbbbbbbbb\.webp" width="1280" height="800"/);
  assert.match(after, /data-hero-loop="\/assets\/hero\/editorial\/home-map\.aaaaaaaaaaaa\.mp4"/);
  assert.doesNotMatch(after, /home-map\.000000000000\.mp4/);
});

test('the recorder refuses markup it cannot resize instead of leaving stale dimensions', async () => {
  const html = `
    <source media="(max-width: 760px)" srcset="/assets/hero/editorial/home-map-compact.111111111111.webp">
    <img src="/assets/hero/editorial/home-map-wide.222222222222.webp" width="1120" height="700" alt="Map">
    <figure data-hero-loop="/assets/hero/editorial/home-map.000000000000.mp4"></figure>`;
  await assert.rejects(pointHomepageAt(html, {
    video: 'home-map.aaaaaaaaaaaa.mp4',
    wide: 'home-map-wide.bbbbbbbbbbbb.webp',
    compact: 'home-map-compact.cccccccccccc.webp',
  }), /no width and height for home-map-compact/);
});
