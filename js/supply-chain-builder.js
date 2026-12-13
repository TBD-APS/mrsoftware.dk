(() => {
  const root = document.querySelector('[data-supply-builder]');
  const summary = root.querySelector('[data-build-summary]');
  const catalogue = root.querySelector('[data-build-catalogue]');
  const lines = root.querySelector('[data-build-lines]');
  const empty = root.querySelector('[data-build-empty]');
  const noSpecialist = root.querySelector('[data-build-no-specialist]');
  const monthlyOutput = root.querySelector('[data-build-monthly]');
  const onceOutput = root.querySelector('[data-build-once]');
  const count = root.querySelector('[data-build-count]');
  const copy = root.querySelector('[data-build-copy]');
  const announcement = root.querySelector('[data-build-announcement]');
  const label = selector => root.querySelector(selector).textContent.trim();
  const addLabel = label('[data-build-add]');
  const removeLabel = label('[data-build-remove]');
  const interestLabel = label('[data-build-interest-label]');
  const money = new Intl.NumberFormat(document.documentElement.lang === 'da' ? 'da-DK' : 'en-GB', {
    style: 'currency', currency: 'DKK', maximumFractionDigits: 0,
  });
  const items = new Map([...catalogue.querySelectorAll('[data-build-card]')].map(card => [card.dataset.buildCard, {
    card,
    toggle: card.querySelector('[data-build-toggle]'),
    name: card.querySelector('[data-build-name]').textContent.trim(),
    price: card.querySelector('[data-build-price]').textContent.trim(),
    once: Number(card.dataset.once ?? 0),
    monthly: Number(card.dataset.monthly ?? 0),
    group: card.dataset.exclusive,
    interest: card.hasAttribute('data-interest'),
  }]));
  const selection = new Set();
  const selectionKey = 'mr-software-shippy-selection';
  const quoteKey = 'mr-software-shippy-quote';
  let quote;
  let drag;

  function renderSelection(announce) {
    let monthly = Number(root.dataset.base);
    let once = 0;
    let specialist = false;
    const rows = [];
    const choices = [];

    for (const [id, item] of items) {
      const selected = selection.has(id);
      const action = selected ? removeLabel : addLabel;
      item.card.classList.toggle('is-selected', selected);
      item.toggle.textContent = action;
      item.toggle.setAttribute('aria-label', `${action} ${item.name}`);
      if (!selected) continue;

      monthly += item.monthly;
      once += item.once;
      specialist ||= item.group === 'specialist';
      choices.push(`• ${item.name}${item.interest ? ' · ' + interestLabel : ''} — ${item.price}`);
      const row = document.createElement('li');
      row.dataset.buildLine = id;
      row.draggable = true;
      const name = document.createElement('strong');
      name.textContent = item.name;
      const price = document.createElement('span');
      price.textContent = item.price;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'button button-secondary';
      remove.dataset.variant = 'outline';
      remove.dataset.buildRemoveLine = id;
      remove.textContent = removeLabel;
      remove.setAttribute('aria-label', `${removeLabel} ${item.name}`);
      row.append(name, price);
      if (item.interest) {
        const interest = document.createElement('small');
        interest.textContent = interestLabel;
        row.append(interest);
      }
      row.append(remove);
      rows.push(row);
    }

    lines.replaceChildren(...rows);
    count.textContent = String(selection.size);
    lines.hidden = rows.length === 0;
    empty.hidden = rows.length > 0;
    noSpecialist.hidden = specialist;
    const monthlyText = money.format(monthly);
    const onceText = money.format(once);
    monthlyOutput.textContent = monthlyText;
    onceOutput.textContent = onceText;
    const totals = [
      `${label('[data-monthly-label]')} · ${label('[data-from]')} ${monthlyText}`,
      `${label('[data-once-label]')} · ${onceText}`,
    ];
    if (announce) announcement.textContent = `${count.parentElement.textContent.trim()}. ${totals.join('. ')}.`;
    quote = [label('[data-build-quote-label]'), ...choices, '', ...totals].join('\n');
    copy.hidden = true;
  }

  function setSelected(id, add) {
    const item = items.get(id);
    if (!item || selection.has(id) === add) return false;
    if (add && item.group) {
      for (const chosen of selection) if (items.get(chosen).group === item.group) selection.delete(chosen);
    }
    if (add) selection.add(id);
    else selection.delete(id);
    return true;
  }

  function changeSelection(id, add) {
    if (!setSelected(id, add)) return;
    renderSelection(true);
    try {
      sessionStorage.removeItem(quoteKey);
      if (selection.size) sessionStorage.setItem(selectionKey, JSON.stringify([...selection]));
      else sessionStorage.removeItem(selectionKey);
      if (history.state?.shippyItems) history.replaceState({ ...history.state, shippyItems: null }, '');
    } catch { showCopy(); }
  }

  function rememberInHistory() {
    history.replaceState({ ...history.state, shippyItems: [...selection] }, '');
  }

  function showCopy() {
    rememberInHistory();
    copy.hidden = !selection.size;
    copy.querySelector('textarea').value = quote;
  }

  // The summary shortcut creates a separate history entry with no state.
  window.addEventListener('hashchange', () => {
    if (!copy.hidden) rememberInHistory();
  });

  // Restore only known IDs. Names, exclusive groups and prices come from this page's catalogue.
  function restoreSelection() {
    let ids = history.state?.shippyItems;
    try { ids ??= JSON.parse(sessionStorage.getItem(selectionKey) ?? '[]'); }
    catch { ids = []; }
    selection.clear();
    if (Array.isArray(ids)) for (const id of ids) setSelected(id, true);
    renderSelection(false);
    if (history.state?.shippyItems) showCopy();
  }

  // A previous navigation may have stopped before the form read the quote.
  // Start every Shippy walkthrough fresh, keeping the catalogue selection intact.
  let clearHandoff;
  function handOffQuote(event) {
    const link = event.target.closest?.('a[data-link-to="contact-shippy"]');
    if (!link || event.defaultPrevented) return;
    const isQuote = link.hasAttribute('data-build-quote');
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1;
    clearTimeout(clearHandoff);
    try {
      sessionStorage.removeItem(quoteKey);
      if (!isQuote || !selection.size || event.altKey) return;
      sessionStorage.setItem(quoteKey, quote);
      // Some browsers copy the opener's tab storage for a new tab. Do not leave
      // that handoff behind for the next ordinary walkthrough in this tab.
      clearHandoff = setTimeout(() => {
        if (newTab || event.defaultPrevented) {
          try { sessionStorage.removeItem(quoteKey); } catch { /* Storage was disabled. */ }
        }
      }, 0);
    } catch {
      if (isQuote && selection.size && copy.hidden) {
        event.preventDefault();
        showCopy();
        copy.querySelector('textarea').focus();
      }
    }
  }
  // The FAQ and final walkthrough links are parsed after this script.
  document.addEventListener('click', handOffQuote, true);
  document.addEventListener('auxclick', event => {
    if (event.button === 1) handOffQuote(event);
  }, true);

  for (const [id, item] of items) {
    item.card.draggable = true;
    item.toggle.addEventListener('click', () => changeSelection(id, !selection.has(id)));
    item.toggle.hidden = false;
  }
  lines.addEventListener('click', event => {
    const remove = event.target.closest('[data-build-remove-line]');
    if (!remove) return;
    const index = [...lines.children].indexOf(remove.closest('[data-build-line]'));
    changeSelection(remove.dataset.buildRemoveLine, false);
    const next = lines.children[Math.min(index, lines.children.length - 1)]?.querySelector('button');
    (next ?? summary.querySelector('h3')).focus();
  });

  function clearDrag() {
    drag?.target.classList.remove('is-drop-target');
    drag = undefined;
  }

  root.addEventListener('dragstart', event => {
    const card = event.target.closest('[data-build-card]');
    const row = event.target.closest('[data-build-line]');
    if (!card && !row) return;
    drag = { id: card?.dataset.buildCard ?? row.dataset.buildLine, add: Boolean(card), target: card ? summary : catalogue };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', drag.id);
    drag.target.classList.add('is-drop-target');
  });

  for (const zone of [summary, catalogue]) {
    zone.addEventListener('dragover', event => {
      if (drag?.target !== zone) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    });
    zone.addEventListener('drop', event => {
      if (drag?.target !== zone) return;
      event.preventDefault();
      changeSelection(drag.id, drag.add);
      clearDrag();
    });
  }
  root.addEventListener('dragend', clearDrag);

  restoreSelection();
  window.addEventListener('pageshow', event => {
    if (event.persisted) restoreSelection();
  });
  for (const element of root.querySelectorAll('[data-build-dynamic]')) element.hidden = false;
})();
