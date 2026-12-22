import { sectionStarter, sectionLimits } from './section-templates.js';

// The editor owns the order and translations; the public shop only receives a published revision.
const types = Object.freeze({ story: 'Tekstsektion', faq: 'Spørgsmål og svar', callout: 'Fremhævet boks',
  benefits: 'Produktfordele', steps: 'Trin for trin', cta: 'Kompakt knap' });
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
const paired = (kind) => kind === 'benefits' || kind === 'steps';
const starter = (kind, locale) => paired(kind) || kind === 'cta'
  ? sectionStarter(kind, locale) : {heading: '', body: ''};
const trimCopy = copy => copy.items
  ? {items: copy.items.map(({heading, text}) => ({heading: heading.trim(), text: text.trim()}))}
  : Object.fromEntries(Object.entries(copy).map(([key, value]) => [key, value.trim()]));
const canonical = blocks => blocks.map(({id, kind, da, en}) => ({id, kind, da:trimCopy(da), en:trimCopy(en)}));
const plain = (s, max, body = false) => s.length > 0 && s.length <= max &&
  !(body ? /[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/u : /[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/u).test(s);
const validCopy = (kind, copy) => {
  if (paired(kind)) return copy.items.every(item =>
    plain(item.heading, sectionLimits.heading) && plain(item.text, sectionLimits.text));
  if (kind === 'cta') return plain(copy.heading, sectionLimits.heading) && plain(copy.label, sectionLimits.label);
  return plain(copy.heading, 100) && plain(copy.body, 500, true);
};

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
      if (paired(block.kind)) {
        const items = node(block.kind === 'steps' ? 'ol' : 'ul');
        items.className = 'room-content-' + block.kind;
        items.dataset.kind = block.kind;
        for (const item of copy.items) {
          const row = node('li');
          row.className = 'room-content-block';
          row.append(node('h3', item.heading || '…'), node('p', item.text));
          items.append(row);
        }
        canvas.append(items);
        continue;
      }
      if (block.kind === 'faq') {
        const details = node('details');
        details.append(node('summary', copy.heading || '…'), node('p', copy.body));
        section.append(details);
      } else {
        section.append(node('h3', copy.heading || '…'));
        if (block.kind !== 'cta') section.append(node('p', copy.body));
        if (block.kind === 'callout' || block.kind === 'cta') {
          const previewLink = node('span', block.kind === 'cta' ? copy.label : cta[locale]);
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
        fields(adjacent?.id, paired(adjacent?.kind) ? 'item-0' : 'heading'); paint();
        if (!adjacent) choices.querySelector('button')?.focus();
      }, 'Fjern modul ' + (index + 1)));
      field.append(title, tools);
      function edit(parent, copy, key, labelText, max, control = key) {
        const label = node('label', labelText + ' · ' + languages[locale]);
        const input = node(key === 'body' || key === 'text' ? 'textarea' : 'input');
        input.dataset.control = control;
        input.value = copy[key];
        input.maxLength = max;
        input.lang = locale;
        input.addEventListener('input', () => { copy[key] = input.value; paint(); });
        label.append(input);
        parent.append(label);
      }
      const copy = block[locale];
      if (paired(block.kind)) {
        const name = block.kind === 'steps' ? 'Trin' : 'Fordel';
        const count = copy.items.length;
        field.append(node('p', 'Tilføj, flyt og fjern punkter på begge sprog samtidig.'));
        const change = (position, apply) => {
          for (const language of Object.keys(languages)) apply(block[language].items, language);
          fields(block.id, 'item-' + position);
          paint();
        };
        for (const [position, item] of copy.items.entries()) {
          const row = node('fieldset');
          row.append(node('legend', name + ' ' + (position + 1)));
          const itemTools = node('div');
          itemTools.className = 'actions';
          const itemName = name.toLowerCase() + ' ' + (position + 1);
          const reorder = offset => change(position + offset, items => {
            const [moved] = items.splice(position, 1);
            items.splice(position + offset, 0, moved);
          });
          const earlier = button('Op', () => reorder(-1), 'Flyt ' + itemName + ' op');
          const later = button('Ned', () => reorder(1), 'Flyt ' + itemName + ' ned');
          const remove = button('Fjern', () => change(Math.min(position, count - 2),
            items => items.splice(position, 1)), 'Fjern ' + itemName);
          earlier.dataset.edge = String(position === 0);
          later.dataset.edge = String(position === count - 1);
          remove.dataset.edge = String(count === 1);
          itemTools.append(earlier, later, remove);
          row.append(itemTools);
          edit(row, item, 'heading', 'Overskrift', sectionLimits.heading, 'item-' + position);
          edit(row, item, 'text', 'Tekst', sectionLimits.text);
          field.append(row);
        }
        const add = button('Tilføj ' + name.toLowerCase(), () => change(count, (items, language) =>
          items.push(starter(block.kind, language).items[0])));
        add.dataset.edge = String(count >= sectionLimits.items);
        field.append(add);
      } else if (block.kind === 'cta') {
        edit(field, copy, 'heading', 'Overskrift', sectionLimits.heading);
        edit(field, copy, 'label', 'Knaptekst', sectionLimits.label);
        field.append(node('p', 'Knappen åbner produktsiden for Mint-blenderen.'));
      } else {
        edit(field, copy, 'heading', block.kind === 'faq' ? 'Spørgsmål' : 'Overskrift', 100);
        edit(field, copy, 'body', block.kind === 'faq' ? 'Svar' : 'Tekst', 500);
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
        !validCopy(block.kind, block[locale])));
      if (invalid !== -1) return report('Udfyld alle felter på både dansk og engelsk i modul ' + (invalid + 1) + '. Brug almindelig tekst.');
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
      const block = {id: crypto.randomUUID(), kind, da: starter(kind, 'da'), en: starter(kind, 'en')};
      blocks.push(block);
      fields(block.id, paired(kind) ? 'item-0' : 'heading');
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
