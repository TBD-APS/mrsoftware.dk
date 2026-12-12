// Public subset of Storagey PilotFixture.cs and its fixed 90/30 example.
// This module runs at build time. The browser receives only rendered examples.
export const pilotDay = '2026-12-12';
const dayMs = 86_400_000;
const anchor = Date.parse(pilotDay);
export const dateAt = (days: number) => new Date(anchor + days * dayMs).toISOString().slice(0, 10);
const dates = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDate = (iso: string) => dates.format(new Date(iso));

export const catalogue = {
  'WRAP-01': { name: 'Papiromslag', unit: 'stk.' },
  'SEAL-02': { name: 'Selvklæbende etiketter', unit: 'ruller' },
  'PAD-03': { name: 'Polerpuder', unit: 'pakker' },
  'TAPE-04': { name: 'Markeringstape', unit: 'ruller' },
};
type Sku = keyof typeof catalogue;
export type Lot = { sku: Sku; code: string; days: number; quantity: number };
type Purchase = { sku: Sku; days: number; quantity: number };
interface Warehouse {
  id: string;
  name: string;
  lots: Lot[];
  purchases: Purchase[];
  reminders: number[];
}
const lot = (sku: Sku, code: string, days: number, quantity: number): Lot => ({ sku, code, days, quantity });
const buy = (sku: Sku, days: number, quantity: number): Purchase => ({ sku, days, quantity });

export const warehouses: Warehouse[] = [
  {
    id: 'west', name: 'Lager Vest', reminders: [14, 30],
    lots: [
      lot('PAD-03', 'W-PAD-017', -2, 6), lot('WRAP-01', 'W-WRP-014', 14, 8),
      lot('SEAL-02', 'W-SEL-030', 30, 20), lot('WRAP-01', 'W-WRP-083', 83, 12),
      lot('TAPE-04', 'W-TAP-093', 93, 24),
    ],
    purchases: [
      buy('WRAP-01', -80, 30), buy('WRAP-01', -50, 45), buy('WRAP-01', -20, 45),
      buy('SEAL-02', -70, 30), buy('SEAL-02', -40, 25), buy('SEAL-02', -12, 35),
      buy('TAPE-04', -75, 15), buy('TAPE-04', -27, 15),
    ],
  },
  {
    id: 'east', name: 'Lager Øst', reminders: [14],
    lots: [lot('WRAP-01', 'E-WRP-108', 48, 45), lot('PAD-03', 'E-PAD-007', 7, 9)],
    purchases: [buy('WRAP-01', -60, 21), buy('WRAP-01', -22, 39)],
  },
];
export const exampleReceipt = lot('WRAP-01', 'DEMO-101', 6, 7);
export type Snapshot = ReturnType<typeof snapshot>;

export function snapshot(warehouse: Warehouse, received: boolean) {
  const lots = [...warehouse.lots, ...(received ? [exampleReceipt] : [])].sort((a, b) => a.days - b.days || a.code.localeCompare(b.code));
  const targetDays = 30;
  const historyDays = 90;
  const recommendations = Object.entries(catalogue).map(([sku, item]) => {
    const history = warehouse.purchases.filter(row => row.sku === sku && row.days >= -historyDays && row.days < 0);
    if (!history.length) return { sku, item, history, purchased: 0, target: 0, eligible: 0, quantity: 0 };
    const purchased = history.reduce((sum, row) => sum + row.quantity, 0);
    const target = Math.ceil(purchased * targetDays / historyDays);
    const eligible = lots.filter(row => row.sku === sku && row.days > targetDays).reduce((sum, row) => sum + row.quantity, 0);
    return { sku, item, history, purchased, target, eligible, quantity: Math.max(0, target - eligible) };
  }).sort((a, b) => b.quantity - a.quantity || a.sku.localeCompare(b.sku));
  const due = lots.filter(row => row.days <= 0 || warehouse.reminders.some(day => row.days <= day)).length;
  return { warehouse, lots, due, recommendations, targetDays, historyDays };
}
