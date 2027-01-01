// Public installation fields the shop editor may put on the page.
// The origin is read from TBD-APS/platformy; this module keeps no copy of it.
const httpsOrigin = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value && !url.username && !url.password ? url.origin : null;
  } catch { return null; }
};

export const publicInstallation = record => {
  const origin = httpsOrigin(record?.hosting?.origin);
  return origin ? Object.freeze({ key: record.key, hosting: Object.freeze({ origin }) }) : null;
};

export const roomShopInstallation = shop => {
  const record = publicInstallation(shop?.installationRecord);
  if (!record) return null;
  return Object.freeze({
    name: shop.page?.brand,
    hosting: record.hosting,
  });
};
