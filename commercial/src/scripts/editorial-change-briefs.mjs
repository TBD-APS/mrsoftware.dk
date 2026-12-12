import { el } from './sales/dom.mjs';

export function mountChangeBriefs(cms, context) {
  const button = document.querySelector('#cms-change-brief');
  const dialog = document.querySelector('#cms-brief-dialog');
  const form = dialog.querySelector('form');
  const input = form.querySelector('textarea');
  const save = form.querySelector('[type="submit"]');
  const close = dialog.querySelector('[data-close-dialog]');
  const title = dialog.querySelector('h2');
  const location = dialog.querySelector('[data-brief-context]');
  const list = dialog.querySelector('[data-brief-list]');
  const status = dialog.querySelector('[role="status"]');
  const sections = new Map();
  let selected;
  let canWrite = false;
  let pending;
  let saving = false;

  async function read(selection, saved = false) {
    try {
      const { briefs } = await cms('change-briefs', { page: selection.page });
      if (selected !== selection || !dialog.open) return;
      const visible = briefs.filter(item => !selection.section || item.section === selection.section);
      list.replaceChildren(...visible.map(item => el('li', {},
        el('strong', {}, sections.get(item.section) ?? selection.pageTitle),
        el('p', {}, item.description),
      )));
      status.textContent = saved ? 'Forslaget er gemt til intern gennemgang.' : visible.length ? '' : 'Der er ingen forslag her endnu.';
    } catch {
      if (selected === selection && dialog.open) status.textContent = saved ? 'Forslaget er gemt. Listen kunne ikke opdateres.' : 'Forslagene kunne ikke hentes.';
    }
  }

  button.addEventListener('click', () => {
    if (saving) return;
    const next = context();
    if (!next) return;
    if (selected?.page !== next.page || selected.section !== next.section) { input.value = ''; pending = undefined; }
    for (const section of next.sections) sections.set(section.id, section.title);
    selected = next;
    location.textContent = next.sectionTitle ? `${next.pageTitle} · ${next.sectionTitle}` : next.pageTitle;
    list.replaceChildren();
    status.textContent = 'Henter forslag …';
    dialog.showModal();
    if (canWrite) input.focus();
    void read(next);
  });
  close.addEventListener('click', () => { if (!saving) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected || !canWrite || saving) return;
    const description = input.value.trim();
    if (!description) { input.focus(); return; }
    const { page, section } = selected;
    const key = JSON.stringify([page, section, description]);
    if (pending?.key !== key) pending = { key, id: crypto.randomUUID() };
    saving = save.disabled = close.disabled = input.readOnly = true;
    let saved = false;
    try {
      await cms('change-brief', { page, section, description, id: pending.id });
      input.value = '';
      pending = undefined;
      saved = true;
    } catch (error) {
      status.textContent = error.code === 'brief_limit_reached' ? 'Siden har nået grænsen for gemte ændringsforslag.' : 'Forslaget kunne ikke gemmes. Prøv igen.';
    } finally { saving = save.disabled = close.disabled = input.readOnly = false; }
    if (saved) void read(selected, true);
  });

  return editable => {
    canWrite = editable;
    form.hidden = !editable;
    button.textContent = title.textContent = editable ? 'Beskriv en større ændring' : 'Ændringsforslag';
    button.hidden = false;
  };
}
