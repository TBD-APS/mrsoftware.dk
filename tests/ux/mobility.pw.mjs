import { expect, test } from '@playwright/test';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from './fixtures.mjs';

const count = {
  id: 'KK-trafiktaelling.1', kind: 'count', label: 'H.C. Andersens Boulevard',
  lat: 55.67796085, lon: 12.5654914, observedAt: '2022-09-22',
  detail: 'Årsdøgntrafik 2022 · 47.900 motorkøretøjer/døgn · 16.200 cykler/døgn',
};
const transparentTile = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"></svg>';

async function stubMapTiles(page, base) {
  const origin = new URL(base).origin;
  await page.route('**/*', route => {
    const request = route.request();
    if (request.resourceType() === 'image' && new URL(request.url()).origin !== origin) {
      return route.fulfill({ contentType: 'image/svg+xml', body: transparentTile });
    }
    return route.fallback();
  });
}

test('the mobility map switches views, isolates source failures and locates supported observations', async ({ context, page }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    const endpointCalls = [];
    const start = Date.now();
    let checkedAt = new Date(start).toISOString();
    let regionalFlights = [];
    await page.clock.setFixedTime(new Date(start));
    const flight = {
      id: 'SAS432', kind: 'air', label: 'SAS432', detail: 'SAS · ADS-B',
      lat: 51.47, lon: -0.46, observedAt: checkedAt,
    };
    const ship = {
      id: '230123456', kind: 'ship', label: 'Test ferry', detail: 'AIS · 12 kn',
      lat: 60.08, lon: 24.91, observedAt: checkedAt,
    };
    await stubMapTiles(page, base);
    await page.route('**/api/mobility/**', route => {
      const key = new URL(route.request().url()).pathname.slice('/api/mobility/'.length);
      endpointCalls.push(key);
      if (key === 'road') return route.fulfill({ status: 503, json: { error: 'source_unavailable' } });
      if (key === 'flight/' + flight.id) return route.fulfill({ json: { item: flight, checkedAt } });
      if (key === 'ship') return route.fulfill({ json: { items: [ship], checkedAt } });
      if (key === 'air') return route.fulfill({ json: { items: regionalFlights, checkedAt } });
      if (['rail', 'count'].includes(key)) {
        return route.fulfill({ json: { items: key === 'count' ? [count] : [], checkedAt } });
      }
      throw new Error('Unexpected mobility request: ' + key);
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base + 'da/demo/mobility/');

    const area = page.locator('#area');
    const style = page.locator('#map-style');
    const map = page.locator('#map');
    const coordinates = page.locator('#map-coordinates');
    const countSwitch = page.locator('#layers input[data-kind="count"]');
    const input = page.locator('#tracking-id');
    const result = page.locator('#lookup-result');
    await expect(map).toBeVisible();
    await expect(page.locator('#layers [data-source-status="road"]')).toHaveAttribute('data-failed', 'true');
    await expect(page.locator('#sample-ids button[data-kind="count"]')).toBeVisible();

    await style.selectOption('terrain');
    await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await style.selectOption('geo');
    await expect(map.locator('.leaflet-control-attribution')).toContainText(/Natural Earth/i);
    await area.selectOption('fi');
    await expect(area).toHaveValue('fi');
    const finlandCenter = await coordinates.textContent();
    await area.selectOption('cph');
    await expect(coordinates).not.toHaveText(finlandCenter);
    await expect(area).toHaveValue('cph');

    await input.fill(count.id);
    await page.locator('#lookup-submit').click();
    // Leaflet keeps the outgoing popup in the DOM during its fade-out.
    const popup = map.locator('.map-popup').last();
    await expect(popup).toContainText(count.id);
    await expect(popup).toContainText(count.label);
    await expect(popup).toContainText('47.900');
    await expect(popup).toContainText('2022');
    await countSwitch.uncheck();
    await expect(popup).toBeHidden();
    await countSwitch.check();
    await page.locator('#sample-ids button[data-kind="count"]').click();
    await expect(popup).toContainText(count.id);
    await expect(input).toHaveValue(count.id);

    const shipSwitch = page.locator('#layers input[data-kind="ship"]');
    await page.locator('#sample-ids button[data-kind="ship"]').click();
    await expect(shipSwitch).toBeChecked();
    await expect(popup).toContainText(ship.id);
    await expect(popup).toContainText('AIS');
    await expect(popup).toContainText('Position observeret');
    await expect(input).toHaveValue(ship.id);
    await shipSwitch.uncheck();
    await expect(popup).toBeHidden();

    await input.fill('DK-PARCEL-123456789');
    await input.press('Enter');
    await expect(result).toContainText(/pakkenum|pakke-ID|pakkesporing|forsendels/i);
    expect(endpointCalls.filter(key => key.startsWith('flight/'))).toEqual([]);
    expect(endpointCalls.filter(key => key.startsWith('ship/'))).toEqual([]);

    await input.fill(flight.id);
    await input.press('Enter');
    await expect(popup.filter({ hasText: count.id })).toBeHidden();
    await expect(popup).toContainText(flight.id);
    await expect(popup).toContainText('ADS-B');
    expect(endpointCalls.filter(key => key.startsWith('flight/'))).toEqual(['flight/' + flight.id]);
    await expect(page.locator('#layers [data-source-status="road"]')).toContainText(/utilgængelig/i);

    // The global callsign lookup must resume once the flight leaves Denmark.
    checkedAt = new Date(start + 60_000).toISOString();
    await page.clock.setFixedTime(new Date(checkedAt));
    regionalFlights = [{ ...flight, lat: 55.62, lon: 12.65, observedAt: checkedAt }];
    await page.locator('#refresh').click();
    await expect(result).toContainText('55,62');
    checkedAt = new Date(start + 6 * 60_000).toISOString();
    await page.clock.setFixedTime(new Date(checkedAt));
    regionalFlights = [];
    flight.lat = 54.23;
    flight.observedAt = checkedAt;
    await page.locator('#refresh').click();
    await expect(result).toContainText('54,23');
    expect(endpointCalls.filter(key => key.startsWith('flight/'))).toHaveLength(2);
  } finally { await app.close(); }
});

test('a ship leaving the overview remains searchable by MMSI with its last observation time', async ({ context, page }) => {
  const app = await startSite();
  try {
    await prepareContext(context, app.base, { signedIn: false });
    const base = app.base.replace('dashboard.mrsoftware.dk', 'mrsoftware.dk');
    const observed = new Date();
    let checkedAt = observed.toISOString();
    const vessel = {
      id: '230654321', kind: 'ship', label: 'Test vessel', detail: 'AIS · 9 kn',
      lat: 59.98, lon: 23.45, observedAt: checkedAt,
    };
    const unknownMmsi = '230111111';
    const unavailableMmsi = '230222222';
    const queried = [];
    let ships = [vessel];
    let lookupUnavailable = false;
    await page.clock.setFixedTime(observed);
    await stubMapTiles(page, base);
    await page.route('**/api/mobility/**', route => {
      const key = new URL(route.request().url()).pathname.slice('/api/mobility/'.length);
      if (['road', 'count', 'rail', 'air', 'ship'].includes(key)) {
        return route.fulfill({ json: { items: key === 'ship' ? ships : [], checkedAt } });
      }
      queried.push(key);
      if (key === 'ship/' + vessel.id) {
        if (lookupUnavailable) return route.fulfill({ status: 503, json: { error: 'source_unavailable' } });
        return route.fulfill({ json: { item: vessel, checkedAt } });
      }
      if (key === 'ship/' + unknownMmsi) return route.fulfill({ json: { item: null, checkedAt } });
      if (key === 'ship/' + unavailableMmsi) return route.fulfill({ status: 503, json: { error: 'source_unavailable' } });
      throw new Error('Unexpected mobility request: ' + key);
    });
    await page.goto(base + 'da/demo/mobility/?area=gulf');
    await expect(page.locator('#area')).toHaveValue('gulf');
    const input = page.locator('#tracking-id');
    const result = page.locator('#lookup-result');
    const popup = page.locator('#map .map-popup').last();
    await page.locator('#sample-ids button[data-kind="ship"]').click();
    await expect(popup).toContainText(vessel.id);
    await expect(result.locator('[data-stale="true"]')).toHaveCount(0);

    // The operator refreshes after the overview window has elapsed.
    const later = new Date(observed.getTime() + 20 * 60_000);
    await page.clock.setFixedTime(later);
    checkedAt = later.toISOString();
    ships = [];
    await page.locator('#refresh').click();
    await expect(page.locator('[data-source-status="ship"]')).toContainText('0 poster');
    await expect(result.locator('[data-stale="true"]')).toBeVisible();
    expect(queried).toEqual(['ship/' + vessel.id]);

    // Refreshing the map should not spend a lookup every minute.
    await input.fill('23011');
    await page.clock.setFixedTime(new Date(later.getTime() + 4 * 60_000));
    await page.locator('#refresh').click();
    await expect(page.locator('#refresh')).toBeEnabled();
    await expect(input).toHaveValue('23011');
    await expect(popup).toContainText(/sidst kendte position/i);
    expect(queried).toEqual(['ship/' + vessel.id]);
    lookupUnavailable = true;
    await page.clock.setFixedTime(new Date(later.getTime() + 5 * 60_000));
    await page.locator('#refresh').click();
    await expect(page.locator('#refresh')).toBeEnabled();
    await expect(result).toContainText(/utilgængelig/i);
    await expect(input).toHaveValue('23011');
    await page.clock.setFixedTime(new Date(later.getTime() + 6 * 60_000));
    await page.locator('#refresh').click();
    await expect(page.locator('#refresh')).toBeEnabled();
    await expect(result).toContainText(/utilgængelig/i);
    expect(queried).toEqual(['ship/' + vessel.id, 'ship/' + vessel.id]);

    lookupUnavailable = false;
    await input.fill('MMSI: ' + vessel.id);
    await input.press('Enter');
    await expect(result).not.toContainText(/utilgængelig/i);
    await expect(popup).toContainText(vessel.id);
    await expect(popup).toContainText(/sidst kendte position/i);
    await expect(result).toContainText(vessel.label);
    await expect(page.locator('#layers input[data-kind="ship"]')).toBeChecked();

    await input.fill(unknownMmsi);
    await input.press('Enter');
    await expect(result).toContainText(/ingen aktuel|ingen.*position|ingen.*observation/i);
    await expect(popup).toBeHidden();

    await input.fill(unavailableMmsi);
    await input.press('Enter');
    await expect(result).toContainText(/utilgængelig/i);
    await expect(popup).toBeHidden();
    expect(queried).toEqual([vessel.id, vessel.id, vessel.id, unknownMmsi, unavailableMmsi].map(id => 'ship/' + id));
  } finally { await app.close(); }
});
