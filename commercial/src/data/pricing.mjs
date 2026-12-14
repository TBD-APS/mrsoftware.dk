// The products a visitor can ask a quote for. Workslip is no longer offered.
export const enquiryProducts = Object.freeze(['tradey', 'shippy']);
export function moneyLabel(monthlyMinor) {
  return monthlyMinor === null ? 'Let’s agree a price' : `DKK ${new Intl.NumberFormat('en-GB', { minimumFractionDigits: monthlyMinor % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(monthlyMinor / 100)}`;
}
// Who each package is for. The catalogue holds prices and includes; this copy is
// part of the page, so a package without a line here shows none.
const pitches = {
  'shippy-track': 'For your own team. Every purchase order, shipment and document on one record.',
  'shippy-share': 'For you and your customers. Each customer sees their own orders, documents and messages.',
  'shippy-control': 'For the whole chain. Container status, carbon, invoices and analytics beside each order.',
};
// Own keys only: a catalogue package id such as "constructor" has no pitch.
export function packagePitch(id) {
  return Object.hasOwn(pitches, id) ? pitches[id] : '';
}
export function packageAction(item, productName) {
  return `Choose ${item.name === productName ? '' : `${productName} `}${item.name}`;
}
export function enquiryContext(search, catalog) {
  const params = new URLSearchParams(search);
  const product = enquiryProducts.includes(params.get('product')) ? params.get('product') : 'shippy';
  const packageId = catalog.packages.find(item => item.id === params.get('package') && item.product === product && item.active)?.id ?? '';
  return { product, packageId };
}
