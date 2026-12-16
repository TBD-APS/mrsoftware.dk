import { initialState, loadState, saveState, recordRoutes } from '../data/scenarios.mjs';
import { nextRoadyDemoPhase } from '../../../js/roady-live-state.js';

const product = document.body.dataset.product;
const record = document.querySelector('[data-scenario]');
if (record) {
  let storage;
  try { storage = localStorage; } catch { storage = null; }
  let { state, persistent } = loadState(product, storage);
  const notice = document.querySelector('#storage-notice');
  const result = document.querySelector('#scenario-result');
  const activity = entry => { state.history.unshift(entry); state.history = state.history.slice(0, 100); };
  const render = () => {
    notice.hidden = persistent;
    const list = document.querySelector('#history-list');
    list.replaceChildren(...state.history.map(item => { const li = document.createElement('li'); li.textContent = item; return li; }));
    if (state.result) result.textContent = state.result;
    if (product === 'tradey') {
      const approve = document.querySelector('#approve-offer');
      if (approve) { approve.disabled = state.approved; approve.textContent = state.approved ? 'Offer approved' : 'Approve offer'; }
      const order = document.querySelector('#existing-order');
      if (order) order.hidden = !state.approved;
      const note = document.querySelector('#order-note');
      if (note) note.textContent = state.approved ? 'Approved example · ready for fulfilment. No real order has been placed.' : 'This is a preview until the offer is approved.';
    }
    if (product === 'producey') {
      document.querySelector('#stock-balance').textContent = (24 + state.receivedKg) + ' kg';
      document.querySelector('#received-kg').disabled = state.receivedKg > 0;
      const submit = document.querySelector('#receipt-form button');
      submit.disabled = state.receivedKg > 0;
      submit.textContent = state.receivedKg > 0 ? 'Receipt posted' : 'Post receipt';
    }
    if (product === 'roady') {
      const ack = document.querySelector('#acknowledge-exception');
      ack.disabled = state.phase !== 'open';
      ack.textContent = state.phase === 'open' ? 'Acknowledge delay' : 'Delay acknowledged';
      document.querySelector('#acknowledge-note').hidden = state.phase === 'resolved';
      document.querySelector('#resolution-form').hidden = state.phase !== 'acknowledged';
    }
    if (product === 'shippy') {
      document.querySelector('#receiver').value = state.receivedBy;
      document.querySelector('#delivery-step').textContent = state.delivered ? 'Delivered · proof recorded' : 'Delivery pending';
      const button = document.querySelector('#delivery-form button');
      button.disabled = state.delivered;
      button.textContent = state.delivered ? 'Delivery complete' : 'Complete delivery';
    }
  };
  const persist = () => { persistent = saveState(product, state, storage); render(); };
  const showResult = message => {
    state.result = message; persist();
    result.scrollIntoView({ block: 'start', behavior: 'instant' }); result.focus({ preventScroll: true });
  };
  document.querySelector('#approve-offer')?.addEventListener('click', () => {
    if (state.approved) return;
    state.approved = true; state.result = 'Order created · ORDER-1048'; activity('Offer approved · example order created'); persist(); location.assign(recordRoutes.order);
  });
  document.querySelector('#delivery-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const receivedBy = document.querySelector('#receiver').value.trim();
    if (!receivedBy || receivedBy.length > 100 || state.delivered) return;
    state.receivedBy = receivedBy; state.delivered = true; activity(`Proof of delivery · received by ${receivedBy}`); showResult(`Delivered to ${receivedBy} · proof of delivery recorded`);
  });
  document.querySelector('#receipt-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const kg = Number(document.querySelector('#received-kg').value);
    if (!Number.isInteger(kg) || kg < 1 || kg > 60 || state.receivedKg > 0) return;
    state.receivedKg = kg;
    activity('Received ' + kg + ' kg from LOT-OAT-32');
    showResult('Receipt posted · ' + (24 + kg) + ' kg in stock');
  });
  document.querySelector('#acknowledge-exception')?.addEventListener('click', () => {
    const phase = nextRoadyDemoPhase(state.phase, 'acknowledge');
    if (phase === state.phase) return;
    state.phase = phase;
    activity('Dispatch desk acknowledged the delay');
    showResult('Acknowledged · confirm the revised pickup');
  });
  document.querySelector('#resolution-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const phase = nextRoadyDemoPhase(state.phase, 'resolve', document.querySelector('#pickup-confirmed').checked);
    if (phase === state.phase) return;
    state.phase = phase;
    activity('15:30 pickup confirmed · exception resolved');
    showResult('Resolved · 15:30 pickup confirmed');
  });
  document.querySelector('#reset-demo').addEventListener('click', () => { state = initialState(product); document.querySelectorAll('form').forEach(form => form.reset()); showResult('The original example is ready again'); });
  render();
  record.removeAttribute('inert');
}
