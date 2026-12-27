// "Billeder og film": every place for a picture or a film, what it must show, and where it sits on the page. The owner
// puts a file in a place, sees it on the real page, saves it as a draft and publishes it.
// The build reads from the same preview pages which places are filled, so the list and the page cannot disagree.
import { isMediaText, mediaElement, mediaFormat, mediaPages, mediaSlots, mediaTextLength } from '../../../cms/site-media-slots.mjs';
import { inlineField } from './inline-field.mjs';
import { MediaProblem, prepareFilm, preparePicture } from './site-media-files.mjs';

const byId = id => document.getElementById(id);
const panel = byId('cms-media'), pageButtons = byId('cms-media-pages'), list = byId('cms-media-list'), frame = byId('cms-media-frame');
const intro = byId('cms-media-intro'), offline = byId('cms-media-offline');
const pageHtml = page => (page === 'home' ? byId('cms-layout').getAttribute('data-layout-da') : panel.getAttribute('data-page-' + page));
const publicPage = page => 'https://mrsoftware.dk/da/' + (page === 'home' ? '' : `products/${page}/`);
const hashPrefix = '#media-';
const phone = matchMedia('(max-width: 55rem)');

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const newTab = (text, href) => Object.assign(element('a', text), { href, target: '_blank', rel: 'noopener' });

async function call(operation, body, seconds = 30) {
  const file = body instanceof Blob;
  const response = await fetch('/api/cms/platform/media-' + operation, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(seconds * 1000),
    headers: { 'Content-Type': file ? body.type : 'application/json', 'X-Requested-With': 'MRSoftware' }, body: file ? body : JSON.stringify(body),
  });
  if (response.ok) return operation === 'file' ? response.blob() : response.json();
  const answer = await response.json().catch(() => null);
  throw new Error(answer?.error?.code ?? 'platform_unavailable');
}
const problems = {
  sign_in_required: 'Du er logget ud. Log ind i en ny fane, og prøv igen her.',
  forbidden: 'Du har ikke adgang til at ændre billeder og film.',
  stale_version: 'Der er ændret noget i et andet vindue. Det nyeste er hentet. Tjek pladsen, og prøv igen.',
  invalid_transition: 'Det var allerede gjort. Det nyeste er hentet.',
  unavailable_file: 'Filen er ikke i CMS længere. Prøv at gemme igen.',
  unsupported_file: 'Filen kan ikke bruges. Vælg et andet format, og prøv igen.',
  file_too_large: 'Filen fylder for meget.',
  film_not_approved: 'Filmen er ikke godkendt til denne plads. Vælg den godkendte MP4-fil.',
  location_in_file: 'Filmen fortæller, hvor den er optaget. Gem den uden placering, og prøv igen.',
};
const explained = issue => (issue instanceof MediaProblem ? issue.message : problems[issue.message] ?? 'CMS svarer ikke lige nu. Prøv igen om lidt.');

function start() {
  const bundled = new Set(panel.dataset.filled.split(' '));
  // What the CMS holds, or null while it takes no files. edits holds what the owner has not saved yet.
  let store = null, shownPage, selected, busy = false;
  const edits = new Map(), addresses = new Map(), turns = new Map(), forms = new Map();
  let originals = new Map();

  const held = id => store?.places[id] ?? {};
  const fingerprint = media => (media ? JSON.stringify([media.picture.file, media.film, media.alt.da, media.alt.en]) : '');
  const texts = id => edits.get(id)?.alt ?? held(id).draft?.alt ?? { da: '', en: '' };
  const unsaved = id => {
    const edit = edits.get(id), saved = held(id).draft?.alt;
    return Boolean(edit) && (Boolean(edit.chosen) || edit.alt.da !== saved?.da || edit.alt.en !== saved?.en);
  };
  const waiting = id => fingerprint(held(id).draft) !== fingerprint(held(id).published);
  const filled = id => bundled.has(id) || Boolean(held(id).published);
  function stateOf(id) {
    if (unsaved(id)) return ['draft', 'Ikke gemt'];
    if (waiting(id)) return ['draft', held(id).draft ? 'Kladde' : 'Fjernes, når du udgiver'];
    if (held(id).published) return ['filled', 'Udgivet'];
    return bundled.has(id) ? ['filled', 'På plads'] : ['missing', 'Mangler'];
  }
  const count = slots => `${slots.filter(slot => filled(slot.id)).length} af ${slots.length}`;
  function showStates() {
    byId('cms-media-count').textContent = count(mediaSlots) + ' på plads';
    for (const button of pageButtons.children)
      button.textContent = `${mediaPages[button.dataset.page]} ${count(mediaSlots.filter(slot => slot.page === button.dataset.page))}`;
    for (const row of list.querySelectorAll('.cms-media-row')) {
      const [state, text] = stateOf(row.dataset.slot), label = row.querySelector('.cms-media-state');
      label.dataset.state = state;
      label.textContent = text;
    }
  }

  // A draft has no address of its own, so its files are shown from memory.
  function address(file) {
    if (!addresses.has(file)) {
      const loading = call('file', { file }, 90).then(blob => URL.createObjectURL(blob));
      addresses.set(file, loading);
      loading.catch(() => addresses.delete(file));
    }
    return addresses.get(file);
  }
  /** What the page will show in this place when the draft is published, with addresses that work in here. */
  async function visible(id) {
    const { chosen } = edits.get(id) ?? {}, { draft } = held(id);
    if (chosen) return { picture: { ...chosen.picture, file: chosen.picture.url }, film: chosen.film?.url, alt: texts(id) };
    if (!draft) return null;
    // A film is only fetched for the place the owner looks at. The others show its picture.
    const [picture, film] = await Promise.all([address(draft.picture.file), draft.film && selected === id ? address(draft.film) : undefined]);
    return { picture: { ...draft.picture, file: picture }, film, alt: texts(id) };
  }
  async function draw(id) {
    const turn = (turns.get(id) ?? 0) + 1, doc = frame.contentDocument;
    turns.set(id, turn);
    if (!doc?.querySelector(`[data-media-slot="${id}"]`)) return;
    let media;
    // Without its file the place keeps what it shows. The next look tries again.
    try { media = await visible(id); } catch { return; }
    if (turns.get(id) !== turn || frame.contentDocument !== doc) return;
    const mark_ = doc.querySelector(`[data-media-slot="${id}"]`), place = mark_.closest('picture') ?? mark_;
    if (!media && !originals.has(id)) return;
    if (!originals.has(id)) originals.set(id, place.cloneNode(true));
    const next = doc.createElement('template');
    if (media) next.innerHTML = mediaElement(id, media, { preview: true, address: file => file });
    place.replaceWith(media ? next.content.firstElementChild : originals.get(id).cloneNode(true));
    if (id === selected) mark();
  }

  // The picture itself is the answer to a click, so it comes into view inside the page and, on a phone, on the screen.
  function mark() {
    const doc = frame.contentDocument;
    for (const place of doc?.querySelectorAll('[data-media-shown]') ?? []) place.removeAttribute('data-media-shown');
    for (const row of list.querySelectorAll('.cms-media-row')) {
      row.setAttribute('aria-pressed', String(row.dataset.slot === selected));
    }
    const place = selected && doc?.querySelector(`[data-media-slot="${selected}"]`);
    if (!place) return;
    place.setAttribute('data-media-shown', '');
    // Leave room above it for the heading it belongs to.
    const view = doc.documentElement;
    view.scrollTo(0, view.scrollTop + place.getBoundingClientRect().top - 96);
  }

  // The chosen row comes on the screen with its form. Beside the page the list scrolls on its own, and the window moves only
  // for what is left. This is for when a place is chosen: a list that moves later would take the form away from the one who
  // is writing in it.
  function follow() {
    const row = list.querySelector(`.cms-media-row[data-slot="${selected}"]`), last = forms.get(selected) ?? row;
    if (!row) return;
    const { top } = row.getBoundingClientRect(), view = list.getBoundingClientRect();
    if (top < view.top || last.getBoundingClientRect().bottom > Math.min(view.bottom, innerHeight)) list.scrollTop += top - view.top;
    for (const part of [last, row]) part.scrollIntoView({ block: 'nearest' });
  }

  // One place's own form, under its row: the file, the description, and what can be done with it now.
  function openForm(slot, row) {
    const form = element('form', '', 'cms-media-edit'), content = element('div'), status = element('p', '', 'cms-media-status');
    const film = slot.kind === 'video', thing = film ? 'filmen' : 'billedet', Thing = film ? 'Filmen' : 'Billedet';
    form.setAttribute('aria-label', slot.title);
    form.noValidate = true;
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    form.append(content, status);
    function say(text, { bad = false, link } = {}) {
      status.dataset.bad = String(bad);
      status.replaceChildren(text, ...(link ? [' ', link] : []));
      if (text) status.scrollIntoView({ block: 'nearest' });
    }

    function render() {
      const { chosen } = edits.get(slot.id) ?? {}, { draft, canUndo } = held(slot.id), present = Boolean(chosen ?? draft);
      const nodes = [];
      if (present) {
        const thumbnail = element('img', '', 'cms-media-thumbnail');
        thumbnail.alt = 'Det valgte billede';
        // Its room is there before the file is, so a late picture does not push the answer below it off the screen.
        const { width, height } = (chosen ?? draft).picture;
        thumbnail.style.aspectRatio = `${width} / ${height}`;
        thumbnail.style.width = `min(100%, ${12 * width / height}rem)`;
        if (chosen) thumbnail.src = chosen.picture.url;
        else address(draft.picture.file).then(url => { thumbnail.src = url; }, () => say('Billedet kan ikke hentes lige nu.', { bad: true }));
        nodes.push(thumbnail);
      }
      const file = Object.assign(element('input'), { type: 'file', accept: film ? 'video/mp4' : 'image/*', hidden: true });
      file.addEventListener('change', () => take(file.files[0]));
      const choose = element('button', (present ? 'Skift ' : 'Vælg ') + (film ? 'film' : 'billede'), 'button secondary');
      choose.type = 'button';
      choose.addEventListener('click', () => file.click());
      const pick = element('div', '', 'cms-media-pick');
      pick.append(file, choose, ...(film ? [element('small', 'Kun godkendte MP4-filer uden lyd, placering eller private oplysninger. Højst 24 MB.')] : []), element('small', 'Du kan også trække filen hertil.', 'cms-media-drop'));
      nodes.push(pick);
      if (present) {
        for (const [language, label] of [['da', 'Beskrivelse på dansk'], ['en', 'Beskrivelse på engelsk']]) {
          const { field, input } = inlineField({ id: `cms-media-${language}`, label, lang: language, maxLength: mediaTextLength, multiline: true,
            hint: `Læses op for dem, der ikke kan se ${thing}. Højst ${mediaTextLength} tegn.`, infoLabel: 'Vis feltinfo', cancelLabel: 'Annullér',
            saveLabel: 'Gem', value: draft?.alt[language] ?? '' });
          const words = texts(slot.id)[language];
          if (input.value !== words) { input.value = words; input.dispatchEvent(new Event('input')); }
          input.addEventListener('input', () => {
            edits.set(slot.id, { ...edits.get(slot.id), alt: { ...texts(slot.id), [language]: input.value } });
            showStates();
            actions();
          });
          nodes.push(field);
        }
      }
      const buttons = element('div', '', 'form-actions');
      nodes.push(buttons);
      function actions() {
        const changed = unsaved(slot.id), button = (text, look, action) => {
          const node = element('button', text, 'button ' + look);
          node.type = action ? 'button' : 'submit';
          if (action) node.addEventListener('click', action);
          return node;
        };
        const page = button('Se på siden', 'secondary', () => frame.scrollIntoView({ block: 'start' }));
        page.classList.add('cms-media-look');
        buttons.replaceChildren(...[
          changed && button('Gem kladde', 'secondary'),
          store.canPublish && (changed || waiting(slot.id)) && button(changed || draft ? 'Udgiv' : 'Udgiv uden ' + thing, 'primary', publish),
          changed && button('Fortryd ændringer', 'secondary', () => { edits.delete(slot.id); settle('Ændringerne er fortrudt.'); }),
          !changed && store.canPublish && canUndo && button('Tag udgivelsen tilbage', 'secondary', undo),
          !changed && draft && button('Fjern ' + thing, 'secondary', remove),
          page,
        ].filter(Boolean));
        for (const node of buttons.children) node.disabled = busy;
      }
      actions();
      choose.disabled = busy;
      form.setAttribute('aria-busy', String(busy));
      content.replaceChildren(...nodes);
      for (const input of content.querySelectorAll('textarea')) input.readOnly = busy;
    }
    function settle(text, options) {
      render();
      showStates();
      draw(slot.id);
      say(text, options);
    }

    async function run(doing, action) {
      if (busy) return;
      busy = true;
      render();
      say(doing);
      let outcome;
      try { outcome = await action(); }
      catch (issue) {
        outcome = [explained(issue), { bad: true, ...(issue.message === 'sign_in_required' ? { link: newTab('Log ind', '/auth/platform-cms/sign-in') } : {}) }];
        if (['stale_version', 'invalid_transition'].includes(issue.message)) store = await call('read', {}).catch(() => store);
        if (issue.message === 'unavailable_file') for (const part of Object.values(edits.get(slot.id)?.chosen ?? {})) delete part.name;
      } finally { busy = false; }
      settle(...outcome);
      // The button that was pressed is gone, so the answer takes over the focus.
      if (!form.contains(document.activeElement)) status.focus({ preventScroll: true });
    }
    const take = file => file && run(film ? 'Gør filmen klar…' : 'Gør billedet klar…', async () => {
      if (film && !confirm('Den originale MP4-fil gemmes med lyd og metadata. Har du fjernet lyd, placering og andre private oplysninger?'))
        return ['Ingen film valgt.'];
      const chosen = await (film ? prepareFilm : preparePicture)(file, slot.ratio === '16:9' ? 2240 : 1280);
      const again = Boolean(texts(slot.id).da);
      edits.set(slot.id, { chosen, alt: texts(slot.id) });
      return [again ? `${Thing} er klar. Passer beskrivelsen stadig?` : `${Thing} er klar. Skriv, hvad man ser.`];
    });
    // Says what is missing, or false when the draft can be saved.
    function incomplete() {
      const words = texts(slot.id);
      for (const [language, name] of [['da', 'dansk'], ['en', 'engelsk']]) {
        if (isMediaText(words[language].trim())) continue;
        content.querySelector('#cms-media-' + language).focus();
        say(words[language].trim() ? `Beskrivelsen på ${name} må ikke have linjeskift, < eller >.` : `Skriv en beskrivelse på ${name}.`, { bad: true });
        return true;
      }
      return false;
    }
    async function saveDraft() {
      const { chosen } = edits.get(slot.id), words = texts(slot.id), alt = { da: words.da.trim(), en: words.en.trim() };
      let media = { ...held(slot.id).draft, alt };
      if (chosen) {
        // A part keeps its name, so trying again after an error does not send a film twice.
        await Promise.all([chosen.picture, chosen.small, chosen.film].filter(Boolean).map(async part => {
          part.name ??= (await call('upload', part.blob, 100)).file;
          addresses.set(part.name, Promise.resolve(part.url));
        }));
        const size = ({ name, width, height }) => ({ file: name, width, height });
        media = { picture: size(chosen.picture), ...(chosen.small ? { small: size(chosen.small) } : {}), ...(film ? { film: chosen.film.name } : {}), alt };
      }
      store = await call('save', { version: store.version, place: slot.id, media });
      edits.delete(slot.id);
    }
    const change = async operation => { store = await call(operation, { version: store.version, place: slot.id, confirmed: true }); };
    const seen = text => [text + ' Det kan ses på siden om et øjeblik.', { link: newTab('Åbn siden', publicPage(slot.page)) }];
    const sending = film ? 'Lægger filmen op. Det kan tage et par minutter…' : 'Gemmer…';
    function publish() {
      const changed = unsaved(slot.id);
      if (changed && incomplete()) return;
      const taken = !changed && !held(slot.id).draft;
      if (!confirm(taken ? `Fjern ${thing} fra pladsen »${slot.title}«? Filen kan stadig vises andre steder. Hentede kopier kan ikke kaldes tilbage.` : `Udgiv ${thing} på mrsoftware.dk nu?`)) return;
      run(changed ? sending : 'Udgiver…', async () => {
        if (changed) await saveDraft();
        await change('publish');
        return taken
          ? [`Fjernelsen er gemt for »${slot.title}«. Siden opdateres normalt inden for 10 sekunder. Andre pladser påvirkes ikke.`, { link: newTab('Åbn siden', publicPage(slot.page)) }]
          : seen('Udgivet.');
      });
    }
    function undo() {
      if (!confirm(`Gendan den forrige udgivelse på pladsen »${slot.title}«? Andre pladser og hentede kopier påvirkes ikke.`)) return;
      run('Tager udgivelsen tilbage…', async () => { await change('undo'); return seen('Pladsen viser det samme som før.'); });
    }
    function remove() {
      if (!confirm(`Fjern ${thing} fra kladden?` + (held(slot.id).published ? ' Siden ændres først, når du udgiver.' : ''))) return;
      run('Fjerner…', async () => {
        store = await call('save', { version: store.version, place: slot.id });
        return [held(slot.id).published ? `${Thing} er fjernet fra kladden. Det er stadig på siden, indtil du udgiver.` : `${Thing} er fjernet.`];
      });
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!unsaved(slot.id) || incomplete()) return;
      run(sending, async () => { await saveDraft(); return ['Kladden er gemt. Besøgende ser den ikke endnu.']; });
    });
    for (const type of ['dragenter', 'dragover']) form.addEventListener(type, event => { event.preventDefault(); form.dataset.drop = ''; });
    form.addEventListener('dragleave', event => { if (!form.contains(event.relatedTarget)) delete form.dataset.drop; });
    form.addEventListener('drop', event => { event.preventDefault(); delete form.dataset.drop; take(event.dataTransfer.files[0]); });
    render();
    row.after(form);
    return form;
  }
  function showForm() {
    const row = list.querySelector(`.cms-media-row[data-slot="${selected}"]`);
    for (const [id, form] of forms) if (id !== selected || !store) { form.remove(); forms.delete(id); }
    if (store && row && !forms.has(selected)) forms.set(selected, openForm(mediaSlots.find(slot => slot.id === selected), row));
    return row;
  }

  function select(id, { reveal = false } = {}) {
    // While a file is on its way, the form that tells about it stays.
    if (busy) return;
    selected = id;
    history.replaceState(null, '', hashPrefix + id);
    const row = showForm();
    mark();
    follow();
    if (held(id).draft?.film) draw(id);
    if (reveal && phone.matches) (store ? row : frame).scrollIntoView({ block: 'start' });
  }
  function showPage(page) {
    if (page === shownPage) return;
    shownPage = page;
    forms.clear();
    for (const button of pageButtons.children) button.setAttribute('aria-pressed', String(button.dataset.page === page));
    list.replaceChildren(...mediaSlots.filter(slot => slot.page === page).map(slot => {
      const row = element('button', '', 'cms-media-row');
      row.type = 'button';
      row.dataset.slot = slot.id;
      row.append(element('strong', slot.title), element('span', '', 'cms-media-state'), element('span', slot.show, 'cms-media-show'),
        element('span', 'Skal sige: ' + slot.why, 'cms-media-why'), element('small', mediaFormat(slot)));
      row.addEventListener('click', () => select(slot.id, { reveal: true }));
      const item = element('li');
      item.append(row);
      return item;
    }));
    showStates();
    frame.title = 'Pladserne på siden ' + mediaPages[page];
    originals = new Map();
    frame.srcdoc = pageHtml(page);
  }
  function open(id) {
    const slot = mediaSlots.find(item => item.id === id);
    if (!slot || busy) return;
    panel.open = true;
    showPage(slot.page);
    select(slot.id);
  }
  const drawPage = () => { for (const slot of mediaSlots) if (slot.page === shownPage && (held(slot.id).draft || edits.has(slot.id))) draw(slot.id); };

  // Without the upload in the CMS, this stays the list it was: what each place must show, and what is missing.
  async function connect() {
    offline.hidden = true;
    try { store = await call('read', {}); }
    catch (issue) {
      if (issue.message === 'unknown_operation') return;
      const again = element('button', 'Prøv igen', 'button secondary');
      again.type = 'button';
      again.addEventListener('click', connect);
      offline.replaceChildren(explained(issue).replace(' Prøv igen om lidt.', '') + ' Du kan se pladserne, men ikke ændre dem.', ' ',
        ...(issue.message === 'sign_in_required' ? [newTab('Log ind', '/auth/platform-cms/sign-in'), ' '] : []), again);
      offline.hidden = false;
      return;
    }
    intro.textContent = 'Vælg en plads, og læg et billede eller en film op. Besøgende ser den først, når du udgiver.';
    showStates();
    showForm();
    follow();
    drawPage();
  }

  pageButtons.append(...Object.keys(mediaPages).map(page => {
    const button = element('button', '', 'button secondary');
    button.type = 'button';
    button.dataset.page = page;
    button.addEventListener('click', () => {
      if (busy) return;
      selected = undefined;
      if (location.hash.startsWith(hashPrefix)) history.replaceState(null, '', location.pathname + location.search);
      if (page === shownPage) { mark(); showForm(); }
      else showPage(page);
    });
    return button;
  }));
  showStates();
  frame.addEventListener('load', () => {
    frame.contentDocument.addEventListener('click', event => {
      const place = event.target.closest('[data-media-slot]');
      if (place && place.dataset.mediaSlot !== selected) select(place.dataset.mediaSlot, { reveal: Boolean(store) });
    });
    drawPage();
    mark();
  });
  // The page is only drawn when somebody looks at it.
  panel.addEventListener('toggle', () => { if (panel.open && !shownPage) showPage('home'); });
  // A file dropped beside its place must not make the browser leave the page.
  for (const type of ['dragover', 'drop']) panel.addEventListener(type, event => event.preventDefault());
  addEventListener('beforeunload', event => { if (busy || [...edits.keys()].some(unsaved)) event.preventDefault(); });
  addEventListener('hashchange', () => open(location.hash.slice(hashPrefix.length)));
  panel.hidden = false;
  if (location.hash.startsWith(hashPrefix)) {
    open(location.hash.slice(hashPrefix.length));
    if (selected) {
      panel.scrollIntoView();
      follow();
    }
  }
  connect();
}

if (panel.dataset.mediaPreview === 'bundled') start();
