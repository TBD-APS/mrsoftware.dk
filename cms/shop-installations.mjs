// Public hosting facts from TBD-APS/platformy installations/shoppy.
// The register has no backoffice field, so a link uses hosting.origin plus /backoffice/.
// Azure names stay in Platform; this file only keeps the address a browser may open.
export const shopInstallations = Object.freeze({
  'shoppy/the-room-prod': Object.freeze({
    key: 'shoppy/the-room-prod',
    hosting: Object.freeze({ origin: 'https://theroom.mrsoftware.dk' }),
  }),
});

export const roomShopInstallation = shop => {
  const record = shop?.installationRecord ?? shopInstallations[shop?.installationKey];
  if (!record || typeof record !== 'object') return null;
  const origin = record.hosting?.origin;
  const backoffice = record.backoffice;
  if ((typeof origin !== 'string' || !origin) && (typeof backoffice !== 'string' || !backoffice)) return null;
  return Object.freeze({
    name: shop.page?.brand,
    ...(typeof origin === 'string' && origin ? { hosting: Object.freeze({ origin }) } : {}),
    ...(typeof backoffice === 'string' && backoffice ? { backoffice } : {}),
  });
};
