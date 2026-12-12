import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchCounts, fetchRoads } from '../mobility/roads.mjs';

const point = (properties, coordinates = [12.5, 55.6]) => ({
  type: 'Feature', properties, geometry: { type: 'Point', coordinates },
});
const collection = features => Response.json({ type: 'FeatureCollection', features });

test('roadworks, closures and queues use their published descriptions and source IDs', async () => {
  const feeds = new Set();
  const work = point({
    featureId: '274197.1', title: 'Vejarbejde i gang', visible: true,
    description: '<p>Begrænsning 80&nbsp;km/t.</p>', kommune: 'Vejdirektoratet',
    lastModifiedString: '2026-04-09T05:10:00+02:00',
  });
  const roads = await fetchRoads(async url => {
    const layer = new URL(url).pathname.split('/').pop();
    feeds.add(layer);
    if (layer === 'current-roadwork.point.json') {
      return collection([
        work,
        point({ ...work.properties, featureId: 'paused', suspended: true }),
        point({ ...work.properties, featureId: 'future', future: true }),
        point({ ...work.properties, featureId: 'hidden', visible: false }),
        point({ ...work.properties, featureId: 'expired', endPeriod: '02-03-2000 kl. 01:24' }),
        point({ ...work.properties, featureId: 'not-yet', beginPeriod: '01-12-2999 kl. 00:01' }),
        point({ ...work.properties, featureId: 'bad-position' }, [null, 55]),
      ]);
    }
    if (layer === 'current-roadblocks.point.json') {
      return collection([point({ featureId: '277394.1', header: 'Spærret vej' })]);
    }
    if (layer === 'current-other-traffic-announcements.point.json') return collection([work]);
    return collection([]);
  });
  assert.ok(feeds.has('current-blocking-roadwork.point.json') && feeds.has('current-queue.point.json'));
  assert.deepEqual(roads, [
    { id: 'VD-277394.1', label: 'Spærret vej', kind: 'road', roadType: 'closure', lat: 55.6, lon: 12.5, observedAt: null, detail: '' },
    {
      id: 'VD-274197.1', label: 'Vejarbejde i gang', kind: 'road', roadType: 'works', lat: 55.6, lon: 12.5,
      observedAt: '2026-04-09T03:10:00.000Z', detail: 'Begrænsning 80 km/t. · Vejdirektoratet',
    },
  ]);
});

test('road categories follow the feed, giving closures priority over duplicate observations', async () => {
  const sharedClosure = point({ featureId: 'mixed', title: 'Vejmelding' });
  const roads = await fetchRoads(async url => {
    const layer = new URL(url).pathname.split('/').pop().split('.')[0];
    return collection([sharedClosure, point({ featureId: layer, title: 'Vejmelding' })]);
  });
  assert.deepEqual(Object.fromEntries(roads.map(road => [road.id, road.roadType])), {
    'VD-mixed': 'closure',
    'VD-current-roadblocks': 'closure',
    'VD-current-blocking-roadwork': 'works',
    'VD-current-roadwork': 'works',
    'VD-current-queue': 'queue',
    'VD-current-other-traffic-announcements': 'other',
  });
});

test('historical counts preserve the year, counting hours, zero counts and per-feature identities', async () => {
  const props = {
    t_nr: 42, vejnavn: 'Testvej', beskrivelse: 'ved torvet', aar: 2024, taelle_dato: 20240920,
    aadt_koretojer: 12800, aadt_cykler: 0, aadt_fod_7_21: 23, aadt_fod_7_19: null,
  };
  const counts = await fetchCounts(async url => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('typeName'), 'k101:trafiktaelling');
    assert.equal(query.get('SRSNAME'), 'EPSG:4326');
    return collection([
      { ...point(props), id: 'trafiktaelling.77' },
      { ...point({ ...props, taelle_dato: 20240231 }, [12.51, 55.62]), id: 'trafiktaelling.85' },
      { ...point({ vejnavn: 'Uden tal', aar: 2025, aadt_cykler: null }), id: 'absent' },
      { ...point(props, [12, 540]), id: 'invalid' },
    ]);
  });
  assert.equal(counts.length, 2);
  assert.deepEqual(counts[0], {
    id: 'KK-trafiktaelling.77', label: 'Testvej', kind: 'count', lat: 55.6, lon: 12.5,
    observedAt: '2024-09-20', detail: 'ved torvet · Årsdøgntrafik 2024 · 12.800 motorkøretøjer/døgn · 0 cykler/døgn · 23 fodgængere kl. 7–21',
  });
  assert.equal(counts[1].id, 'KK-trafiktaelling.85');
  assert.equal(counts[1].observedAt, null);
});

test('empty feeds succeed, while upstream outages and unrecognised data fail explicitly', async () => {
  assert.deepEqual(await fetchRoads(async () => collection([])), []);
  await assert.rejects(fetchRoads(async () => new Response(null, { status: 503 })), /503/);
  // One failing feed keeps the layers that did load.
  const partial = await fetchRoads(async url => url.includes('roadblocks')
    ? new Response(null, { status: 503 })
    : collection(url.includes('current-queue') ? [point({ featureId: 'q1', header: 'Kø' })] : []));
  assert.deepEqual(partial.map(road => [road.id, road.roadType]), [['VD-q1', 'queue']]);
  await assert.rejects(fetchCounts(async () => Response.json({ message: 'unavailable' })), /GeoJSON/);
});

test('escaped markup in feed text is stripped rather than revived as HTML', async () => {
  const roads = await fetchRoads(async url => collection(url.includes('roadblocks') ? [point({
    featureId: 'esc', header: '&lt;b&gt;Vigtigt&lt;/b&gt; &amp; spærret', description: '<p>a &lt;i&gt;b&lt;/i&gt;</p>',
  })] : []));
  assert.equal(roads[0].label, 'Vigtigt & spærret');
  assert.equal(roads[0].detail, 'a b');
});

test('literal comparison signs in feed text keep the words between them', async () => {
  const roads = await fetchRoads(async url => collection(url.includes('roadblocks') ? [point({
    featureId: 'cmp', header: 'Bredde &lt; 3 m &gt; 2 m', description: '<p>Højde < 4 m, vægt > 3 t</p>',
  })] : []));
  assert.equal(roads[0].label, 'Bredde < 3 m > 2 m');
  assert.equal(roads[0].detail, 'Højde < 4 m, vægt > 3 t');
});

test('text that only looks like a tag keeps its words, while real formatting tags are stripped', async () => {
  const roads = await fetchRoads(async url => collection(url.includes('roadblocks') ? [point({
    featureId: 'tag', header: 'Strækning A<B og C>D', description: '<p class="x">Se <a href="https://example.dk">omkørsel</a><br/>nu</p>',
  })] : []));
  assert.equal(roads[0].label, 'Strækning A<B og C>D');
  assert.equal(roads[0].detail, 'Se omkørsel nu');
});
