// A fresh tab starts with the fixture. Only in-memory state changes.
const warehouses = [...document.querySelectorAll('[data-warehouse]')];
const snapshots = [...document.querySelectorAll('[data-example]')];
const receive = document.querySelector('[data-receive]');
const reset = document.querySelector('[data-reset]');
const receipt = document.querySelector('[data-receipt-complete]');
const announcement = document.querySelector('[data-announcement]');
const received = new Set();
let selected = 'west';

function showSnapshot() {
  const hasReceipt = received.has(selected);
  for (const item of warehouses) item.setAttribute('aria-pressed', String(item.dataset.warehouse === selected));
  for (const item of snapshots) item.hidden = item.dataset.example !== selected + (hasReceipt ? '-receipt' : '-baseline');
  receive.disabled = hasReceipt;
  receipt.hidden = !hasReceipt;
}
for (const item of warehouses) item.addEventListener('click', () => {
  selected = item.dataset.warehouse;
  showSnapshot();
  announcement.textContent = item.textContent;
});
receive.addEventListener('click', () => {
  received.add(selected);
  showSnapshot();
  announcement.textContent = 'Eksempelparti DEMO-101 tilføjet i denne fane.';
});
reset.addEventListener('click', () => {
  received.clear();
  selected = 'west';
  showSnapshot();
  announcement.textContent = 'Demoen er nulstillet.';
});
for (const controls of document.querySelectorAll('[data-controls]')) controls.hidden = false;
