import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openBackoffice } from '../cms/room-browser/open-backoffice.js';
import { roomShopPage, theRoom } from '../cms/room-shops.mjs';
import { roomShopInstallation } from '../cms/shop-installations.mjs';
import { readPlatformyInstallation, resolveRoomShop } from '../cms/read-shop-installation.mjs';
import { secondShop } from './helpers/room-second-shop.mjs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const html = await readFile(new URL('../cms/room-browser/index.html', import.meta.url), 'utf8');
const installationOf = page => {
  const [, described] = /data-room-installation="([^"]*)"/.exec(page);
  return JSON.parse(described.replace(/&#(\d+);/g, (_, sign) => String.fromCharCode(sign)));
};

test('the backoffice link follows the selected shop installation', async () => {
  const asked = [];
  const nordicShop = await resolveRoomShop(theRoom, async key => {
    asked.push(key);
    return { key, hosting: { origin: 'https://room-shop.example' }, azure: { containerApp: 'ca-hidden' } };
  });
  const nordic = openBackoffice({ name: theRoom.page.brand, installation: roomShopInstallation(nordicShop) });
  const other = openBackoffice({ name: secondShop.page.brand, installation: roomShopInstallation(secondShop) });
  assert.deepEqual(asked, ['shoppy/the-room-prod']);
  assert.equal(nordic.href, 'https://room-shop.example/backoffice/');
  assert.equal(nordic.label, 'Åbn backoffice · HER NORDIC');
  assert.equal(nordic.target, '_blank');
  assert.equal(nordic.rel, 'noopener');
  assert.equal(other.href, 'https://second-shop.test/backoffice/');
  assert.equal(other.label, 'Åbn backoffice · Anden Butik');
  assert.equal(openBackoffice({ name: 'Uden adresse', installation: {} }), null);
  assert.equal(openBackoffice({ name: 'Eget link', installation: { backoffice: 'https://books.example/backoffice/' } }), null);
  assert.equal(roomShopInstallation(await resolveRoomShop(theRoom, async () => null)), null);
  assert.equal(roomShopInstallation(await resolveRoomShop(theRoom, async () => { throw new Error('platformy unavailable'); })), null);
  assert.doesNotMatch(roomShopPage(html, await resolveRoomShop(theRoom, async () => null)), /data-room-installation=/);

  const first = installationOf(roomShopPage(html, nordicShop));
  const next = installationOf(roomShopPage(html, secondShop));
  assert.equal(first.hosting.origin, 'https://room-shop.example');
  assert.equal(first.azure, undefined);
  assert.equal(openBackoffice({ name: theRoom.page.brand, installation: first }).href, nordic.href);
  assert.equal(openBackoffice({ name: secondShop.page.brand, installation: next }).href, other.href);

  const fetched = await readPlatformyInstallation('shoppy/the-room-prod', {
    fetch: async url => {
      assert.match(String(url), /repos\/TBD-APS\/platformy\/contents\/installations\/shoppy\/the-room-prod\.json/);
      return new Response(JSON.stringify({ key: 'shoppy/the-room-prod', hosting: { origin: 'https://fetched-shop.example' } }));
    },
  });
  assert.equal(fetched.hosting.origin, 'https://fetched-shop.example');
  assert.equal(await readPlatformyInstallation('shoppy/the-room-prod', {
    fetch: async () => new Response('missing', { status: 404 }),
  }), null);

  const bundle = await mkdtemp(join(tmpdir(), 'shop-installation-'));
  try {
    await writeFile(join(bundle, 'shop-installation.json'), JSON.stringify({
      key: 'shoppy/the-room-prod', hosting: { origin: 'https://built-shop.example' }, azure: { containerApp: 'ca-hidden' },
    }));
    const built = await readPlatformyInstallation('shoppy/the-room-prod', { bundle, gh: false });
    assert.equal(built.hosting.origin, 'https://built-shop.example');
    assert.equal(built.azure, undefined);
  } finally { await rm(bundle, { recursive: true, force: true }); }
});
