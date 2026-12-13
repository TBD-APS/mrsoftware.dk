// The monthly price is read from the shop catalog. The page does not keep its own amount.
export const SHOP_PRICES_URL = 'https://shop.mrsoftware.dk/api/v1/shop/mr-software/catalog';

const VAT_RATE_BP = 2500;
const packageId = /^[a-z0-9][a-z0-9-]{1,39}$/u;
const legacyPackageId = /^workslip-[a-z]+$/u;
const packageName = /^[\p{L}\p{N} .'-]{1,80}$/u;

export function addedVat(netMinor) {
  if (!Number.isSafeInteger(netMinor) || netMinor < 0) return null;
  return Math.floor((netMinor * VAT_RATE_BP + 5000) / 10000);
}

export function formatNetMinor(netMinor, locale) {
  if (!Number.isSafeInteger(netMinor) || netMinor < 0) return null;
  const kroner = Math.floor(netMinor / 100);
  const ore = netMinor % 100;
  const grouped = String(kroner).replace(/\B(?=(\d{3})+(?!\d))/g, locale === 'da' ? '.' : ',');
  const amount = ore === 0 ? grouped : `${grouped}${locale === 'da' ? ',' : '.'}${String(ore).padStart(2, '0')}`;
  return locale === 'da' ? `${amount} kr.` : `DKK ${amount}`;
}

function validPackage(item) {
  if (typeof item.id !== 'string' || !packageId.test(item.id)) return false;
  if (typeof item.name !== 'string' || !packageName.test(item.name)) return false;
  if (!Number.isSafeInteger(item.netMinor) || item.netMinor < 0) return false;
  const vat = addedVat(item.netMinor);
  return item.vatMinor === vat && item.grossMinor === item.netMinor + vat;
}

// A usable catalog is Danish kroner, excluding VAT, and each card-priced package agrees with its own VAT.
export function readShopPrices(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (payload.currency !== 'DKK' || payload.priceBasis !== 'excluding_vat' || payload.vatRateBp !== VAT_RATE_BP) return null;
  const rows = Array.isArray(payload.items) ? payload.items : Array.isArray(payload.packages) ? payload.packages : null;
  if (!rows) return null;
  const packages = new Map();
  for (const item of rows) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    // The old /prices list only held Workslip packages and is checked as a whole: every
    // Workslip entry needs a workslip- id and a card price, or the list is not used.
    if (item.checkoutMode === undefined) {
      if (item.product !== 'workslip') continue;
      if (typeof item.id !== 'string' || !legacyPackageId.test(item.id)) return null;
      if (!validPackage(item) || packages.has(item.id)) return null;
      packages.set(item.id, item.netMinor);
      continue;
    }
    if (item.checkoutMode === 'quote' || item.netMinor === null) continue;
    // The v1 catalog covers every product. One unusable item (an unknown checkout mode,
    // an unexpected id or name, or an amount that disagrees with its VAT) is left out on
    // its own, so it cannot blank the prices of other products. A page that names it in
    // data-shop-amount then shows the missing-price status for that block only.
    if (item.checkoutMode !== 'card' || !validPackage(item)) continue;
    if (packages.has(item.id)) return null;
    packages.set(item.id, item.netMinor);
  }
  return packages;
}

export function applyShopPrices(document, packages) {
  const locale = document.documentElement?.lang === 'da' ? 'da' : 'en';
  for (const block of document.querySelectorAll('[data-shop-prices]')) {
    let missing = packages === null;
    for (const amount of block.querySelectorAll('[data-shop-amount]')) {
      const netMinor = packages?.get(amount.getAttribute('data-shop-amount'));
      const text = netMinor === undefined ? null : formatNetMinor(netMinor, locale);
      if (text === null) {
        missing = true;
        amount.textContent = '';
        continue;
      }
      amount.textContent = text;
    }
    const status = block.querySelector('.shop-offer-status');
    if (status) status.hidden = !missing;
    block.setAttribute('aria-busy', 'false');
  }
}

export async function bootShopPrices(document, fetchImpl = globalThis.fetch) {
  const blocks = [...document.querySelectorAll('[data-shop-prices]')];
  if (blocks.length === 0) return;
  for (const block of blocks) block.setAttribute('aria-busy', 'true');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetchImpl(SHOP_PRICES_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const packages = response.ok ? readShopPrices(await response.json()) : null;
    applyShopPrices(document, packages);
  } catch {
    applyShopPrices(document, null);
  } finally {
    clearTimeout(timer);
    for (const block of document.querySelectorAll('[data-shop-prices]')) block.setAttribute('aria-busy', 'false');
  }
}

if (typeof document !== 'undefined' && document.querySelector?.('[data-shop-prices]')) bootShopPrices(document);
