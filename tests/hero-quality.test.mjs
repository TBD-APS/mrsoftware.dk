import assert from 'node:assert/strict';
import test from 'node:test';
const { pointHomepageAt } = await import('../tools/record-world-map-film.mjs');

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
