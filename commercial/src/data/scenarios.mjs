export const publicOrigin = 'https://demos.mrsoftware.dk';
export const scenarioVersion = 1;
export const products = {
  workslip: { name: 'Workslip', number: '01', category: 'Field service', summary: 'From checklist to hours and materials, while you are on the job.', route: '/workslip/jobs/ws-1042/', code: 'WS-1042', title: 'Kitchen service', detail: 'Holm & Co · Aarhus · 2 checklist items', action: 'Finish the checklist and save your time.' },
  tradey: { name: 'Tradey', number: '02', category: 'Food trade', summary: 'Review an offer with everything in one place. Turn it into an order.', route: '/tradey/offers/offer-1048/', code: 'OFFER-1048', title: 'Summer produce offer', detail: 'Nordic Kitchen · 120 kg · DKK 2,400', action: 'Check the quantities and approve the example offer.' },
  shippy: { name: 'Shippy', number: '03', category: 'Shipping', summary: 'Follow a shipment to its destination and keep the proof of delivery.', route: '/shippy/shipments/shp-2048/', code: 'SHP-2048', title: 'Aarhus delivery', detail: 'Nordic Kitchen · 2 pallets · Aarhus', action: 'Record who received the shipment and complete delivery.' },
  producey: { name: 'Producey', number: '04', category: 'Factory stock', summary: 'Receive a supplier lot and see the balance update.', route: '/producey/receipts/rcv-1042/', code: 'RCV-1042', title: 'Receive a batch of oats', detail: 'Dry store A · LOT-OAT-32 · 24 kg in stock', action: 'Receive the expected 60 kg and check the new balance.' },
  roady: { name: 'Roady', number: '05', category: 'Transport operations', summary: 'Take ownership of a delay, then close it once its revised pickup is confirmed.', route: '/roady/exceptions/exc-1042/', code: 'EXC-1042', title: 'Pickup delayed at North Terminal', detail: 'North Terminal · Loading delay · Dispatch desk', action: 'Acknowledge, confirm a revised pickup and resolve.' },
};
export const offlinePilotProducts = Object.freeze(['tradey', 'shippy', 'producey', 'roady']);
export const recordRoutes = {
  job: '/workslip/jobs/ws-1042/', material: '/workslip/materials/mat-101/',
  offer: '/tradey/offers/offer-1048/', order: '/tradey/orders/order-1048/',
  shipment: '/shippy/shipments/shp-2048/', receipt: '/producey/receipts/rcv-1042/', exception: '/roady/exceptions/exc-1042/',
};
export const productRoutes = product => [`/${product}/`, `/${product}/install/`, ...Object.values(recordRoutes).filter(route => route.startsWith(`/${product}/`))];
export const stateKey = product => `mrsoftware-demo:${product}:v${scenarioVersion}`;
export function initialState(product) {
  if (product === 'workslip') return { checked: [], minutes: 0, quantity: 12, history: ['Job ready · example data'], result: '', resultKind: '' };
  if (product === 'tradey') return { approved: false, history: ['Offer ready · example data'], result: '' };
  if (product === 'shippy') return { receivedBy: '', delivered: false, history: ['Shipment in transit · example data'], result: '' };
  if (product === 'producey') return { receivedKg: 0, history: ['Stock opening balance: 24 kg'], result: '' };
  if (product === 'roady') return { phase: 'open', history: ['Exception recorded · pickup running late'], result: '' };
  throw new Error('Unknown demo.');
}
export function validState(product, value) {
  if (!value || !Array.isArray(value.history) || value.history.length > 100 || !value.history.every(item => typeof item === 'string' && item.length <= 300) || typeof value.result !== 'string' || value.result.length > 300) return false;
  if (product === 'workslip') return ['', 'job', 'material'].includes(value.resultKind) && Array.isArray(value.checked) && value.checked.every(id => ['supply', 'connections'].includes(id)) && Number.isInteger(value.minutes) && value.minutes >= 0 && value.minutes <= 1440 && Number.isInteger(value.quantity) && value.quantity >= 0 && value.quantity <= 999;
  if (product === 'tradey') return typeof value.approved === 'boolean';
  if (product === 'shippy') return typeof value.delivered === 'boolean' && typeof value.receivedBy === 'string' && value.receivedBy.length <= 100;
  if (product === 'producey') return Number.isInteger(value.receivedKg) && value.receivedKg >= 0 && value.receivedKg <= 60;
  if (product === 'roady') return ['open', 'acknowledged', 'resolved'].includes(value.phase);
  return false;
}
export function loadState(product, storage) {
  try {
    const raw = storage.getItem(stateKey(product));
    const value = raw ? JSON.parse(raw) : initialState(product);
    return { state: validState(product, value) ? value : initialState(product), persistent: true };
  } catch { return { state: initialState(product), persistent: false }; }
}
export function saveState(product, state, storage) {
  try { storage.setItem(stateKey(product), JSON.stringify(state)); return true; } catch { return false; }
}
// A scanned link can only resolve to this seeded material. Production QR labels
// use the owned canonical hostname; loopback/current-origin links also work.
export function materialPath(input, currentOrigin) {
  const code = input.trim();
  if (code.toUpperCase() === 'MAT-101') return recordRoutes.material;
  try {
    const url = new URL(code);
    if (![publicOrigin, currentOrigin].includes(url.origin) || url.username || url.password || url.search || url.hash) return null;
    return url.pathname === recordRoutes.material ? recordRoutes.material : null;
  } catch { return null; }
}
