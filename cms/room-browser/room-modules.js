// The editor owns the order and translations; the public shop only receives a published revision.
const types = Object.freeze({ story: 'Tekstsektion', faq: 'Spørgsmål og svar', callout: 'Fremhævet boks' });
const languages = { da: 'Dansk', en: 'English' };
const cta = { da: 'Se Mint-blenderen', en: 'See the Mint blender' };
const node = (tag, text) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text });
const button = (text, run, label) => {
  const b = node('button', text);
  b.type = 'button';
  b.className = 'quiet';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', run);
  return b;
};
const canonical = (blocks) => blocks.map(({id, kind, da, en}) => ({id, kind,
  da: {heading: da.heading.trim(), body: da.body.trim()},
  en: {heading: en.heading.trim(), body: en.body.trim()}}));
const plain = (s, max, body) => s.length > 0 && s.length <= max &&
  !(body ? /[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u : /[<>\u0000-\u001f\u007f-\u009f]/u).test(s);

export function mountRoomModules(root, { context, canEdit, canPublish, call }) {
  const list = root.querySelector('[data-module-list]');
  const choices = root.querySelector('[data-module-choices]');
  const canvas = root.querySelector('[data-module-preview]');
  const status = root.querySelector('[data-module-status]');
  const save = root.querySelector('[data-module-save]');
  const publish = root.querySelector('[data-module-publish]');
  const rollback = root.querySelector('[data-module-rollback]');
  const localeInput = root.querySelector('[data-module-language]');
  const widthInput = root.querySelector('[data-module-width]');
  const dialog = root.querySelector('dialog');
  const dialogCopy = dialog.querySelector('p');
  let action = null;
  let state, blocks = [], baseline = '[]', busy = false;
  const dirty = () => baseline !== JSON.stringify(canonical(blocks));

  const confirm = (kind) => {
    action = kind;
    dialogCopy.textContent = kind === 'publish' ? 'Den gemte rækkefølge og tekst bliver synlig på butikkens forside.'
      : 'Den forrige udgivelse gendannes. Hvis dette er den første, fjernes modulerne fra forsiden. Kladden bevares.';
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
  dialog.addEventListener('close', () => {
    const next = action;
    action = null;
    if (dialog.returnValue === 'confirm' && next) void update(next);
  });

  function controls() {
    save.disabled = busy || !canEdit || !dirty();
    publish.hidden = !canPublish;
    publish.disabled = busy || !canPublish || dirty() || !state?.draft || state.draft.revision === state.publishedRevision;
    rollback.hidden = !canPublish || !state?.publishedRevision || state.canRollback !== true;
    rollback.disabled = busy || rollback.hidden;
    for (const add of choices.querySelectorAll('button')) add.disabled = busy || !canEdit || blocks.length >= 8;
    for (const element of list.querySelectorAll('input, textarea, button')) {
      element.disabled = busy || !canEdit || element.dataset.edge === 'true';
    }
  }

  function paint() {
    const locale = localeInput.value;
    canvas.lang = locale;
    canvas.dataset.width = widthInput.value;
    canvas.replaceChildren();
    if (!blocks.length) {
      const empty = node('p', 'Tilføj et modul for at se, hvordan det placeres på forsiden.');
      empty.lang = 'da';
      canvas.append(empty);
    }
    for (const block of blocks) {
      const copy = block[locale];
      const section = node('section');
      section.className = 'room-content-block room-content-' + block.kind;
      section.dataset.kind = block.kind;
      if (block.kind === 'faq') {
        const details = node('details');
        details.append(node('summary', copy.heading || '…'), node('p', copy.body));
        section.append(details);
      } else {
        section.append(node('h3', copy.heading || '…'), node('p', copy.body));
        if (block.kind === 'callout') {
          const previewLink = node('span', cta[locale]);
          previewLink.className = 'room-module-cta';
          section.append(previewLink);
        }
      }
      canvas.append(section);
    }
    controls();
  }

  function fields(focusId, focusControl) {
    list.replaceChildren();
    const locale = localeInput.value;
    for (const [index, block] of blocks.entries()) {
      const field = node('fieldset');
      field.dataset.moduleId = block.id;
      const title = node('legend', (index + 1) + '. ' + types[block.kind]);
      const move = (offset, control) => {
        const to = index + offset;
        if (to < 0 || to >= blocks.length) return;
        [blocks[index], blocks[to]] = [blocks[to], blocks[index]];
        fields(block.id, to === 0 && control === 'up' ? 'down' : to === blocks.length - 1 && control === 'down' ? 'up' : control);
        paint();
      };
      const tools = node('div'); tools.className = 'actions';
      const up = button('Flyt op', () => move(-1, 'up'), 'Flyt modul ' + (index + 1) + ' op');
      const down = button('Flyt ned', () => move(1, 'down'), 'Flyt modul ' + (index + 1) + ' ned');
      up.dataset.edge = String(index === 0); down.dataset.edge = String(index === blocks.length - 1);
      up.dataset.control = 'up'; down.dataset.control = 'down';
      tools.append(up, down, button('Fjern', () => {
        blocks.splice(index, 1);
        const adjacent = blocks[Math.min(index, blocks.length - 1)];
        fields(adjacent?.id, 'heading'); paint();
        if (!adjacent) choices.querySelector('button')?.focus();
      }, 'Fjern modul ' + (index + 1)));
      field.append(title, tools);
      for (const [key, labelText, max] of [
        ['heading', block.kind === 'faq' ? 'Spørgsmål' : 'Overskrift', 100],
        ['body', block.kind === 'faq' ? 'Svar' : 'Tekst', 500],
      ]) {
        const label = node('label', labelText + ' · ' + languages[locale]);
        const input = node(key === 'heading' ? 'input' : 'textarea');
        input.dataset.control = key;
        input.value = block[locale][key];
        input.maxLength = max;
        input.lang = locale;
        input.addEventListener('input', () => { block[locale][key] = input.value; paint(); });
        label.append(input);
        field.append(label);
      }
      list.append(field);
    }
    controls();
    if (focusId) list.querySelector('[data-module-id="' + focusId + '"] [data-control="' + focusControl + '"]')?.focus();
  }

  function report(message) { status.textContent = message; }
  async function update(kind) {
    if (busy) return;
    if (kind === 'draft' && save.disabled || kind === 'publish' && publish.disabled || kind === 'rollback' && rollback.disabled) return;
    const input = { context, document: 'page-room-home', expectedVersion: state.version };
    if (kind === 'draft') {
      input.blocks = canonical(blocks);
      const invalid = input.blocks.findIndex(block => ['da', 'en'].some(locale =>
        !plain(block[locale].heading, 100, false) || !plain(block[locale].body, 500, true)));
      if (invalid !== -1) return report('Udfyld overskrift og tekst på både dansk og engelsk i modul ' + (invalid + 1) + '. Brug almindelig tekst.');
    } else {
      input.revision = kind === 'publish' ? state.draft.revision : state.publishedRevision;
      input.confirmed = true;
    }
    busy = true;
    controls();
    try {
      state = await call('room-modules-' + kind, input);
      if (kind === 'draft') baseline = JSON.stringify(input.blocks);
      report(kind === 'draft' ? 'Modulkladden er gemt. Butikken er uændret.'
        : kind === 'publish' ? 'Modulerne er udgivet på forsiden.' : 'Forrige visning er gendannet. Din kladde er uændret.');
    } catch (issue) {
      report(issue.message === 'stale_version' || issue.message === 'stale_revision'
        ? 'Der findes en nyere version. Kopiér evt. dine ændringer, og genindlæs siden.'
        : 'Ændringen kunne ikke gennemføres. Din kladde står stadig på skærmen.');
    } finally { busy = false; controls(); }
  }

  for (const [kind, label] of Object.entries(types)) {
    choices.append(button(label, () => {
      if (!canEdit || busy || blocks.length >= 8) return;
      const block = {id: crypto.randomUUID(), kind, da: {heading: '', body: ''}, en: {heading: '', body: ''}};
      blocks.push(block);
      fields(block.id, 'heading');
      paint();
    }, 'Tilføj ' + label.toLocaleLowerCase('da-DK')));
  }
  localeInput.addEventListener('change', () => { fields(); paint(); });
  widthInput.addEventListener('change', paint);
  save.addEventListener('click', () => { void update('draft'); });
  publish.addEventListener('click', () => confirm('publish'));
  rollback.addEventListener('click', () => confirm('rollback'));

  call('room-modules-read', {context, document: 'page-room-home'}).then(view => {
    state = view;
    blocks = structuredClone(view.draft?.blocks ?? []);
    baseline = JSON.stringify(canonical(blocks));
    root.hidden = false;
    fields();
    paint();
  }).catch(issue => {
    if (issue.message === 'unknown_operation') return; // Server flag off.
    report('Indholdsmoduler kunne ikke hentes. Genindlæs for at prøve igen.');
    root.querySelector('[data-module-controls]').hidden = true;
    root.hidden = false;
  });
}
