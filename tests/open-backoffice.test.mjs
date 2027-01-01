import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openBackoffice } from '../cms/room-browser/open-backoffice.js';
import { roomShopPage, theRoom } from '../cms/room-shops.mjs';
import { roomShopInstallation } from '../cms/shop-installations.mjs';
import { secondShop } from './helpers/room-second-shop.mjs';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../cms/room-browser/index.html', import.meta.url), 'utf8');
const installationOf = page => {
  const [, described] = /data-room-installation="([^"]*)"/.exec(page);
  return JSON.parse(described.replace(/&#(\d+);/g, (_, sign) => String.fromCharCode(sign)));
};

test('the backoffice link follows the selected shop installation', () => {
  const nordic = openBackoffice({ name: theRoom.page.brand, installation: roomShopInstallation(theRoom) });
  const other = openBackoffice({ name: secondShop.page.brand, installation: roomShopInstallation(secondShop) });
  assert.equal(nordic.href, 'https://theroom.mrsoftware.dk/backoffice/');
  assert.equal(nordic.label, 'Åbn backoffice · HER NORDIC');
  assert.equal(nordic.target, '_blank');
  assert.equal(nordic.rel, 'noopener');
  assert.equal(other.href, 'https://second-shop.test/backoffice/');
  assert.equal(other.label, 'Åbn backoffice · Anden Butik');
  assert.equal(openBackoffice({ name: 'Uden adresse', installation: {} }), null);
  assert.equal(openBackoffice({ name: 'Eget link', installation: { backoffice: 'https://books.example/backoffice/' } }).href,
    'https://books.example/backoffice/');

  const first = installationOf(roomShopPage(html, theRoom));
  const next = installationOf(roomShopPage(html, secondShop));
  assert.equal(openBackoffice({ name: theRoom.page.brand, installation: first }).href, nordic.href);
  assert.equal(openBackoffice({ name: secondShop.page.brand, installation: next }).href, other.href);
});
