// Unmounted private authoring source. The future authenticated Room broker must
// supply the reviewed binding, server-derived permission scope, request and renderer.
// This module never fetches, mounts itself, opens a public article, or stores drafts locally.
export const articleSite = Object.freeze({ site: 'the-room' });
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const key = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
const locale = value => value === 'da' || value === 'en';
const statuses = Object.freeze({ draft: 'Kladde', in_review: 'Til godkendelse', published: 'Udgivet', archived: 'Arkiveret' });
const types = Object.freeze({ paragraph: 'Brødtekst', heading2: 'Overskrift', note: 'Note', list: 'Liste', image: 'Billede', model: '3D-model', cta: 'Link', facts: 'Fakta', table: 'Tabel' });
const copy = value => structuredClone(value);
// The exact installation comes from a verified private broker, not a public asset constant.
const bindingMatches = (binding, verified) => binding?.site === articleSite.site && verified?.site === articleSite.site
  && uuid(verified.installationId) && binding.installationId === verified.installationId;
export const acceptsArticleScope = (binding, scope, verifiedBinding) => bindingMatches(binding, verifiedBinding) && scope?.read === true;
const realVersion = v => Number.isSafeInteger(v) && v >= 1;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
// The unmounted request adapter must read the actual same-origin broker HTTP response.
// A plain Error message, malformed success or ambiguous transport failure is never proof of rejection.
const definitiveValidation=new WeakSet(), accessRefusal=new WeakSet();
export const isArticleAccessRefusal=error=>accessRefusal.has(error);
export async function readArticleBrokerResponse(response, operation) {
  if(response.redirected)throw Error('invalid_response');
  // The canonical same-origin adapter checks URL and redirect before reaching this reader.
  // A real 401/403 closes read conservatively, even if its body is malformed. It is not
  // a definitive mutation receipt and never unlocks a pending write for another retry.
  if(response.status===401 || response.status===403){const denied=Error(response.status===401?'sign_in_required':'forbidden');accessRefusal.add(denied);try{void response.body?.cancel().catch(()=>{});}catch{}throw denied;}
  if(response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error('invalid_response');
  const body=await response.json();
  if(response.ok)return body;
  const code=body?.error?.code;
  const error=new Error(typeof code==='string'?code:'invalid_response');
  if(operation==='mutate' && response.status===400 && code==='invalid_request' && record(body) && Object.keys(body).length===1 && record(body.error) && Object.keys(body.error).length===1)definitiveValidation.add(error);
  throw error;
}
const validEntry = entry => record(entry) && key(entry.id) && key(entry.slug) && locale(entry.locale)
  && Object.hasOwn(statuses, entry.status) && realVersion(entry.version) && uuid(entry.editToken)
  && record(entry.draft) && entry.draft.kind === 'article' && entry.draft.slug === entry.slug && entry.draft.locale === entry.locale
  && Array.isArray(entry.draft.body) && (entry.published == null || (record(entry.published) && realVersion(entry.published.version)
    && entry.published.version <= entry.version && record(entry.published.input) && entry.published.input.slug === entry.slug && entry.published.input.locale === entry.locale
    && (entry.published.contentWithheld === true ? entry.published.needsReview === true && Object.keys(entry.published.input).length === 2 : entry.published.needsReview !== true)))
  && (entry.status !== 'archived' || entry.published == null) && (entry.status !== 'published' || entry.published?.version === entry.version);
const validSummary = item => record(item) && key(item.id) && key(item.slug) && locale(item.locale) && Object.hasOwn(statuses, item.status)
  && realVersion(item.version) && typeof item.title === 'string';
const validBody = body => record(body) && body.kind === 'article' && key(body.slug) && locale(body.locale)
  && typeof body.title === 'string' && typeof body.intro === 'string' && Array.isArray(body.body) && body.body.length <= 100
  && body.body.every(b => record(b) && Object.hasOwn(types, b.type));
export const articleAddress = (slug, language) => key(slug) && locale(language) ? `${language === 'en' ? '/en' : ''}/articles/${slug}/` : null;
export function blankArticle(language = 'da') {
  return { kind: 'article', slug: '', locale: locale(language) ? language : 'da', title: '', intro: '', heroAssetId: '', heroAlt: '',
    body: [], topics: [], relatedProductIds: [], relatedContentIds: [], seoTitle: '', seoDescription: '', sources: [] };
}
export function blankBlock(type) {
  switch (type) {
    case 'paragraph': case 'heading2': return { type, text: '' };
    case 'note': return { type, label: '', text: '' };
    case 'list': return { type, items: [] };
    case 'image': case 'model': return { type, assetId: '', alt: '', caption: '' };
    case 'cta': return { type, label: '', href: '' };
    case 'facts': return { type, rows: [] };
    case 'table': return { type, columns: ['', ''], rows: [], caption: '' };
    default: throw new Error('invalid_block');
  }
}
// All changes clone the full current document, including fields not displayed.
// The server still validates complete content, ownership, CAS and references.
export function articleMutation(action, id, expectedToken, input, mutationKey) {
  if (!['create', 'edit', 'review', 'publish', 'archive'].includes(action) || !key(id) || !uuid(mutationKey)
    || (action === 'create' ? expectedToken !== null : !uuid(expectedToken))
    || ((action === 'create' || action === 'edit') ? !validBody(input) : input != null)) throw new Error('invalid_request');
  return { key: mutationKey, action, id, expectedToken, ...(input == null ? {} : { input: copy(input) }) };
}
const same = (left, right) => {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => same(item, right[index]));
  if (!record(left) || !record(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(name => Object.hasOwn(right, name) && same(left[name], right[name]));
};
const lines = value => String(value).split('\n');
// Normalize only the explicitly submitted snapshot; local editing retains blank lines and edges.
function submittedDraft(value, editedLists) { const result=copy(value); const clean=items=>Array.isArray(items)?items.map(line=>line.trim()).filter(Boolean):items;
  for(const name of ['topics','relatedProductIds','relatedContentIds'])if(editedLists.has(value[name]))result[name]=clean(value[name]);
  result.body.forEach((block,index)=>{if(block.type==='list'&&editedLists.has(value.body[index].items))block.items=clean(block.items);}); return result; }
const errorCopy = Object.freeze({ preview_unavailable: 'Forhåndsvisningen blev afbrudt. Åbn en ny forhåndsvisning. Din kladde er stadig gemt.',
  sign_in_required: 'Log ind igen for at åbne artiklen.', stale_version: 'En nyere version findes. Genindlæs, før du gemmer igen.',
  forbidden: 'Din konto har ikke adgang til denne handling.', invalid_request: 'Kontrollér felterne.',
  invalid_transition: 'Handlingen kan ikke gennemføres fra denne status.', idempotency_conflict: 'Forsøget er ændret. Genindlæs artiklen.' });

// Contract of the future route mapper, not an actual HTTP client. Every response
// must echo the reviewed binding. Reading a private body never permits publication.
const activeMounts=new WeakMap();
export function mountRoomArticles(root, { binding, verifiedBinding, scope, request, renderPreview, randomKey = () => crypto.randomUUID() } = {}) {
  const mount={};if(root){const previous=activeMounts.get(root);activeMounts.set(root,mount);previous?.cancel?.();}
  const isCurrentMount=()=>activeMounts.get(root)===mount;
  if (!root || !acceptsArticleScope(binding, scope, verifiedBinding) || typeof request !== 'function' || typeof renderPreview !== 'function') {
    if (root) { root.hidden = true; root.replaceChildren(); }
    return null;
  }
  // The host creates a new authenticated mount for every session/binding replacement.
  binding=copy(binding);verifiedBinding=copy(verifiedBinding);scope=copy(scope);
  const doc = root.ownerDocument;
  const element = (tag, text, attrs = {}) => {
    const node = doc.createElement(tag); if (text !== null && text !== undefined) node.textContent = text;
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  };
  const button = (text, click, attrs = {}) => {
    const node = element('button', text, { type: 'button', ...attrs }); node.addEventListener('click', click); return node;
  };
  const select = (label, choices, onChange) => {
    const wrap = element('label', label), input = element('select', null, { 'aria-label': label });
    for (const [value, text] of choices) input.append(element('option', text, { value }));
    input.addEventListener('change', () => onChange(input.value)); wrap.append(input); return [wrap, input];
  };
  const title = element('h2', 'Artikler · HER NORDIC');
  const help = element('p', 'Privat artikelredigering. Forhåndsvisning viser kun den gemte version; kladden ændrer ikke den udgivne artikel.');
  const status = element('p', 'Henter artikler…', { role: 'status' });
  const alert = element('p', '', { role: 'alert' }); alert.hidden = true;
  const filters = element('div', null, { class: 'actions' });
  const listing = element('section', null, { 'aria-label': 'Artikler' });
  const editor = element('section', null, { 'aria-label': 'Artikelredigering' });
  const preview = element('section', null, { 'aria-label': 'Privat gemt forhåndsvisning' }); preview.hidden = true;
  let entries = [], current = null, draft = null, newId = null, busy = false, conflict = false, pending = null, generation = 0;
  const editedLists=new WeakSet();
  let readRevoked = false, listStale = false;
  let previewAbort = null;
  let langFilter = '', stateFilter = '';
  let canEdit = scope.edit === true, canReview = canEdit && scope.review === true, canPublish = canEdit && scope.publish === true;
  let canArchive = canEdit && scope.archive === true;
  const dirty = () => draft && (newId !== null || !same(draft, current?.draft));
  const [languageLabel, language] = select('Sprog', [['', 'Alle sprog'], ['da', 'Dansk'], ['en', 'English']], value => { langFilter = value; paintList(); });
  const [stateLabel, state] = select('Status', [['', 'Alle statusser'], ...Object.entries(statuses)], value => { stateFilter = value; paintList(); });
  const create = button('Ny artikel', () => startNew(), { class: 'quiet' }); create.hidden = !canEdit;
  const retryList=button('Opdater artikelliste',()=>perform(async()=>{await loadList();status.textContent='Artikellisten er opdateret.';}),{class:'quiet'});retryList.hidden=true;
  filters.append(languageLabel,stateLabel,create,retryList);
  root.replaceChildren(title, help, status, alert, filters, listing, editor, preview); root.hidden = false;mount.cancel=clearPreview;
  function fail(error) { alert.textContent = errorCopy[error?.message] ?? 'Forbindelsen blev afbrudt. Prøv samme handling igen.'; alert.hidden = false; }
  function clearError() { alert.textContent = ''; alert.hidden = true; }
  function clearPreview() { generation++; previewAbort?.abort(); previewAbort = null; preview.replaceChildren(); preview.hidden = true; }
  async function call(operation, data = {}, signal) {
    if(!isCurrentMount())throw Error('preview_cancelled');
    const answer = await request(operation, { binding: copy(binding), ...data },signal);
    if(!isCurrentMount())throw Error('preview_cancelled');
    if (!bindingMatches(answer?.binding, verifiedBinding)) throw new Error('forbidden');
    return answer;
  }
  function editable() { return !readRevoked && canEdit && !busy && !conflict && !pending && current?.status !== 'archived' && draft?.body?.every(b => Object.hasOwn(types, b.type)); }
  function paintList() {
    listing.replaceChildren();
    for (const item of entries.filter(value => (!langFilter || value.locale === langFilter) && (!stateFilter || value.status === stateFilter))) {
      const row = element('p'); const open = button(`${item.title} · ${item.locale.toUpperCase()} · ${statuses[item.status]}`, () => openEntry(item.id), { class: 'quiet' });
      open.disabled = busy || Boolean(pending) || Boolean(dirty()); row.append(open); listing.append(row);
    }
    if (!listing.childElementCount) listing.append(element('p', 'Ingen artikler med dette filter.'));
    retryList.hidden=!listStale || readRevoked; retryList.disabled=busy; create.hidden = !canEdit; create.disabled = busy || Boolean(pending) || Boolean(dirty());
  }
  function refreshActions() {
    paintList();
    const edit = editable();
    for (const field of editor.querySelectorAll('[data-article-edit]')) field.disabled = !edit || field.dataset.locked === 'true';
    const save = editor.querySelector('[data-save]'); if (save) save.disabled = !edit || !dirty();
    for (const release of editor.querySelectorAll('[data-release]')) release.disabled = busy || conflict || Boolean(pending) || Boolean(dirty()) || !current
      || !({review:canReview,publish:canPublish,archive:canArchive}[release.dataset.release]);
    const show = editor.querySelector('[data-preview]'); if (show) show.disabled = busy || conflict || Boolean(pending) || Boolean(dirty()) || !current;
    const discard = editor.querySelector('[data-discard]'); if (discard) discard.disabled = busy || (Boolean(pending) && !conflict) || (!dirty() && !conflict);
    const retry = editor.querySelector('[data-retry]'); if (retry) retry.hidden = !pending || conflict;
  }
  function changed() { clearPreview(); refreshActions(); }
  function field(parent, label, value, assign, { multiline = false, locked = false } = {}) {
    const wrap = element('label', label), input = element(multiline ? 'textarea' : 'input', null, { 'data-article-edit': '' });
    input.value = typeof value === 'string' ? value : ''; if (locked) input.dataset.locked = 'true';
    input.addEventListener('input', () => { assign(input.value); changed(); }); wrap.append(input); parent.append(wrap); return input;
  }
  function listField(parent, label, value, assign) { return field(parent, label, Array.isArray(value) ? value.join('\n') : '', text => {const raw=lines(text);editedLists.add(raw);assign(raw);}, { multiline: true }); }
  function cellsField(parent, label, value, assign, width = 2) {
    // One editable field for each existing cell, rather than a JSON textarea.
    const table = element('fieldset'); table.append(element('legend', label));
    (value ?? []).forEach((row, i) => {
      const group = element('div'); (row ?? []).forEach((cell, j) => field(group, `Række ${i + 1}, felt ${j + 1}`, cell, text => { value[i][j] = text; assign(value); }));
      group.append(button(`Fjern række ${i + 1}`, () => { value.splice(i, 1); assign(value); paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' })); table.append(group);
    });
    table.append(button('Tilføj række', () => { value.push(Array.from({ length: width }, () => '')); assign(value); paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' })); parent.append(table);
  }
  function paintBlocks(parent) {
    draft.body.forEach((block, index) => {
      const card = element('fieldset'); card.append(element('legend', `${index + 1}. ${types[block.type] ?? 'Ukendt blok'}`));
      const edit = (name, label, multiline = false) => field(card, label, block[name], value => { block[name] = value; }, { multiline });
      switch (block.type) {
        case 'paragraph': case 'heading2': edit('text', 'Tekst', true); break;
        case 'note': edit('label', 'Titel'); edit('text', 'Tekst', true); break;
        case 'list': {
          listField(card, 'Punkter – ét pr. linje', block.items, value => { block.items = value; });
          const label = element('label', 'Nummereret liste'), ordered = element('input', null, { type: 'checkbox', 'data-article-edit': '' });
          ordered.checked = block.ordered === true; ordered.addEventListener('change', () => { block.ordered = ordered.checked; changed(); });
          label.append(ordered); card.append(label); break;
        }
        case 'image': case 'model': edit('assetId', 'Medie-ID'); edit('alt', 'Alternativ tekst'); edit('caption', 'Billedtekst'); break;
        case 'cta': edit('label', 'Linktekst'); edit('href', 'Internt link'); break;
        case 'facts': cellsField(card, 'Faktarækker', block.rows ?? [], value => { block.rows = value; }); break;
        case 'table': {
          const columns = block.columns ?? ['', ''];
          columns.forEach((value, i) => field(card, `Kolonne ${i + 1}`, value, text => { columns[i] = text; block.columns = columns; }));
          const resize = (count) => { block.columns = count > columns.length ? [...columns, ''] : columns.slice(0, count);
            block.rows = (block.rows ?? []).map(row => count > columns.length ? [...row, ''] : row.slice(0, count)); paintEditor(); changed(); };
          const plus = button('Tilføj kolonne', () => resize(columns.length + 1), { class: 'quiet', 'data-article-edit': '' });
          const minus = button('Fjern sidste kolonne', () => resize(columns.length - 1), { class: 'quiet', 'data-article-edit': '' });
          if (columns.length >= 5) plus.dataset.locked = 'true'; if (columns.length <= 2) minus.dataset.locked = 'true'; card.append(plus, minus);
          cellsField(card, 'Tabelrækker', block.rows ?? [], value => { block.columns = columns; block.rows = value; }, columns.length);
          edit('caption', 'Tabeltekst'); break;
        }
        default: card.append(element('p', 'Bloktypen er ikke understøttet. Artiklen kan ikke gemmes her.')); break;
      }
      const actions = element('div', null, { class: 'actions' });
      for (const [text, offset] of [['Flyt op', -1], ['Flyt ned', 1]]) {
        const move = button(`${text} blok ${index + 1}`, () => { const to = index + offset; if (to < 0 || to >= draft.body.length) return;
          [draft.body[index], draft.body[to]] = [draft.body[to], draft.body[index]]; paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' });
        if (index + offset < 0 || index + offset >= draft.body.length) move.dataset.locked = 'true'; actions.append(move);
      }
      actions.append(button(`Fjern blok ${index + 1}`, () => { draft.body.splice(index, 1); paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' })); card.append(actions); parent.append(card);
    });
    let type = 'paragraph'; const [chooser, choice] = select('Bloktype', Object.entries(types), value => { type = value; }); choice.dataset.articleEdit = '';
    const add = button('Tilføj blok', () => { if (draft.body.length < 100) { draft.body.push(blankBlock(type)); paintEditor(); changed(); } }, { 'data-article-edit': '' });
    if (draft.body.length >= 100) add.dataset.locked = 'true'; parent.append(chooser, add);
  }
  function paintEditor() {
    editor.replaceChildren(); if (!draft) return;
    editor.append(element('h3', newId ? 'Ny artikel' : `Artikel · ${statuses[current.status]}`));
    if (current) { editor.append(element('p', `Gemt version ${current.version}${current.published ? ` · Udgivet version ${current.published.version}` : ' · Ikke udgivet'}`));
      if (current.needsReview) editor.append(element('p', 'Kilden kræver gennemgang før udgivelse.')); }
    const details = element('fieldset'); details.append(element('legend', 'Indhold'));
    field(details, 'Titel', draft.title, value => { draft.title = value; }); field(details, 'Indledning', draft.intro, value => { draft.intro = value; }, { multiline: true });
    if (current?.published?.contentWithheld === true) editor.append(element('p', 'Den tidligere udgivelse er bevaret, men skjult her indtil en særskilt gennemgang. Du kan rette og få den nye kladde vurderet.', { role: 'status' }));
    const lockedAddress = Boolean(current?.published);
    field(details, 'Slug', draft.slug, value => { draft.slug = value; }, { locked: lockedAddress });
    const [wrap, choice] = select('Artikelens sprog', [['da', 'Dansk'], ['en', 'English']], value => { draft.locale = value; changed(); });
    choice.value = draft.locale; choice.dataset.articleEdit = ''; if (lockedAddress) choice.dataset.locked = 'true'; details.append(wrap);
    field(details, 'Herobillede-ID', draft.heroAssetId, value => { draft.heroAssetId = value; }); field(details, 'Hero alternativ tekst', draft.heroAlt, value => { draft.heroAlt = value; });
    editor.append(details);
    const blocks = element('section', null, { 'aria-label': 'Indholdsblokke' }); blocks.append(element('h4', 'Indholdsblokke')); paintBlocks(blocks); editor.append(blocks);
    const meta = element('fieldset'); meta.append(element('legend', 'SEO og referencer'));
    field(meta, 'SEO-titel', draft.seoTitle, value => { draft.seoTitle = value; }); field(meta, 'SEO-beskrivelse', draft.seoDescription, value => { draft.seoDescription = value; }, { multiline: true });
    listField(meta, 'Emner – ét pr. linje', draft.topics, value => { draft.topics = value; }); listField(meta, 'Produkt-ID’er – ét pr. linje', draft.relatedProductIds, value => { draft.relatedProductIds = value; });
    listField(meta, 'Relaterede artikel-ID’er – ét pr. linje', draft.relatedContentIds, value => { draft.relatedContentIds = value; });
    const sources = draft.sources ?? [];
    sources.forEach((source, i) => { const section = element('fieldset'); section.append(element('legend', `Kilde ${i + 1}`));
      for (const [name, label] of [['title', 'Titel'], ['publisher', 'Udgiver'], ['url', 'URL'], ['reviewedOn', 'Dato']]) field(section, label, source[name], value => { source[name] = value; });
      section.append(button(`Fjern kilde ${i + 1}`, () => { sources.splice(i, 1); draft.sources = sources; paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' })); meta.append(section); });
    meta.append(button('Tilføj kilde', () => { sources.push({ title: '', publisher: '', url: '', reviewedOn: '' }); draft.sources = sources; paintEditor(); changed(); }, { class: 'quiet', 'data-article-edit': '' })); editor.append(meta);
    const actions = element('div', null, { class: 'actions' });
    if (canEdit) actions.append(button('Gem kladde', () => begin(newId ? 'create' : 'edit'), { 'data-save': '' }));
    if (current) actions.append(button('Vis gemt kladde', () => showPreview(), { class: 'quiet', 'data-preview': '' }));
    if (canReview && current && ['draft', 'in_review'].includes(current.status)) actions.append(button('Godkend til udgivelse', () => begin('review'), { 'data-release': 'review' }));
    if (canPublish && current?.status === 'in_review') actions.append(button('Udgiv godkendt artikel', () => begin('publish'), { 'data-release': 'publish' }));
    if (canArchive && current && current.status !== 'archived') actions.append(button('Arkivér artikel', () => begin('archive'), { class: 'quiet', 'data-release': 'archive' }));
    actions.append(button('Genindlæs / kassér lokale ændringer', () => discard(), { class: 'quiet', 'data-discard': '' }));
    actions.append(button('Prøv samme handling igen', () => sendPending(), { class: 'quiet', 'data-retry': '' })); editor.append(actions); refreshActions();
  }
  function useEntry(entry) {
    if (!validEntry(entry)) throw new Error('invalid_request');
    current = copy(entry); draft = copy(entry.draft); newId = null; conflict = false; pending = null;
    clearPreview(); paintEditor();
  }
  async function perform(fn) {
    if (busy || !isCurrentMount()) return; busy = true; root.setAttribute('aria-busy', 'true'); clearError(); refreshActions();
    try { await fn(); } catch (error) { if(isCurrentMount())fail(error); }
    finally { busy = false; if(isCurrentMount()){root.setAttribute('aria-busy', 'false'); refreshActions();} }
  }
  function revokeRead(){ readRevoked=true; canEdit=canReview=canPublish=canArchive=false; entries=[];current=null;draft=null;newId=null;pending=null;clearPreview();paintEditor(); }
  // Access loss belongs to the authenticated mount, not the current preview generation.
  function previewAccessRefusal(error){if(!isArticleAccessRefusal(error))return false;if(isCurrentMount()&&!readRevoked){revokeRead();fail(error);}return true;}
  async function loadList() {
    let reply; try {reply=await call('list');if(reply.scope?.read!==true)throw Error('forbidden');}catch(error){if(['forbidden','sign_in_required'].includes(error?.message))revokeRead();throw error;} if (!Array.isArray(reply.items) || !reply.items.every(validSummary) || new Set(reply.items.map(item => item.id)).size !== reply.items.length) throw new Error('invalid_request');
    // The collection-specific scope comes from the signed broker. A later read can narrow the opening capabilities;
    // broadening requires a new authenticated mount. The server independently checks them on every mutation.
    canEdit = canEdit && reply.scope.edit === true;
    canReview = canEdit && canReview && reply.scope.review === true;
    canPublish = canEdit && canPublish && reply.scope.publish === true;
    canArchive = canEdit && canArchive && reply.scope.archive === true;
    entries = reply.items.map(copy); listStale=false; paintList();
  }
  function openEntry(id) { if (dirty() || pending) return; return perform(async () => { const reply = await call('read', { id });
    if (reply.entry?.id !== id) throw new Error('invalid_request'); useEntry(reply.entry); status.textContent = 'Artikel hentet.'; }); }
  function startNew() { if (!canEdit || dirty() || pending || busy) return; current = null; draft = blankArticle(language.value || 'da'); newId = randomKey();
    conflict = false; clearPreview(); clearError(); paintEditor(); status.textContent = 'Ny privat kladde.'; }
  function discard() { if (busy || (pending && !conflict)) return; const id = current?.id; current = null; draft = null; newId = null; pending = null; conflict = false; clearPreview(); paintEditor();
    return perform(async () => { await loadList(); if (id) { const reply = await call('read', { id }); if (reply.entry?.id !== id) throw new Error('invalid_request'); useEntry(reply.entry); } status.textContent = 'Seneste gemte version hentet.'; }); }
  function begin(action) {
    if (busy || pending || conflict || (['create', 'edit'].includes(action) ? !editable() || !dirty() : dirty() || !current) ||
      (action === 'review' && !canReview) || (action === 'publish' && !canPublish) || (action === 'archive' && !canArchive)) return;
    try { pending = articleMutation(action, newId ?? current.id, current?.editToken ?? null,
      action === 'create' || action === 'edit' ? submittedDraft(draft,editedLists) : null, randomKey()); } catch (error) { fail(error); return; }
    clearPreview(); return sendPending();
  }
  function sendPending() { if (!pending || conflict || busy) return; return perform(async () => {
    const sent = pending; const before = current;
    try {
      const answer = await call('mutate', { mutation: sent }); const entry = answer.entry;
      // Do not infer success from a status code or render an optimistic state.
      if (answer.mutationKey !== sent.key || !validEntry(entry) || entry.id !== sent.id || entry.editToken === sent.expectedToken ||
        (sent.action === 'create' ? entry.version !== 1 : entry.version !== before.version + (['edit', 'archive'].includes(sent.action) ? 1 : 0)) ||
        (sent.action === 'create' && entry.published != null) ||
        (['edit', 'review'].includes(sent.action) && !same(entry.published ?? null, before.published ?? null)) ||
        (['review', 'publish', 'archive'].includes(sent.action) && !same(entry.draft, before.draft)) ||
        (['create', 'edit'].includes(sent.action) && (!same(entry.draft, sent.input) || entry.status !== 'draft')) ||
        (sent.action === 'review' && entry.status !== 'in_review') || (sent.action === 'publish' && (entry.status !== 'published' || entry.published?.version !== entry.version || !same(entry.published?.input, before.draft))) ||
        (sent.action === 'archive' && (entry.status !== 'archived' || entry.published != null))) throw new Error('invalid_response');
      useEntry(entry); status.textContent = 'Serveren har bekræftet ' + statuses[entry.status].toLowerCase() + ' · version ' + entry.version + '.';
    } catch (error) {
      if(definitiveValidation.has(error) && pending===sent)pending=null;
      else if(isArticleAccessRefusal(error)){if(isCurrentMount())revokeRead();}
      else if(['forbidden','sign_in_required'].includes(error?.message))throw Error('connection_lost');
      else if(['stale_version','idempotency_conflict','invalid_request','invalid_transition'].includes(error?.message))conflict=true;
      throw error;
    }
    // The verified mutation receipt is final; a later list error cannot turn it into a conflict.
    try { await loadList(); } catch(error) {
      if(!readRevoked) {listStale=true; entries=entries.filter(item=>item.id!==current.id);entries.push({id:current.id,slug:current.slug,locale:current.locale,status:current.status,version:current.version,title:current.draft.title});}
      status.textContent += readRevoked?' Adgangen kunne ikke bekræftes igen.':' Artikellisten kunne ikke opdateres.';
    }
  }); }
  function showPreview() { if (dirty() || pending || conflict || !current) return; const selected=current;clearPreview();const ticket=generation;
    const controller=new AbortController();previewAbort=controller;
    const abandoned=()=>!isCurrentMount() || controller.signal.aborted || ticket!==generation || dirty();
    return perform(async()=>{
      try{
        const reply=await call('preview',{id:selected.id,editToken:selected.editToken,version:selected.version},controller.signal);
        if(abandoned())return;
        if(current?.id!==selected.id || current?.editToken!==selected.editToken || reply.id!==selected.id || reply.editToken!==selected.editToken ||
          reply.version!==selected.version || !validBody(reply.draft) || !same(reply.draft,selected.draft))throw Error('stale_version');
        const stage=element('div');preview.replaceChildren(stage);
        await renderPreview(stage,copy(reply.draft),{id:selected.id,editToken:selected.editToken,version:selected.version},controller.signal,previewAccessRefusal);
        if(abandoned() || current?.editToken!==selected.editToken || !stage.isConnected)return;
        preview.prepend(element('h3',`Privat gemt version ${selected.version}`));preview.hidden=false;
      }catch(error){if(previewAccessRefusal(error))return;if(abandoned() || error?.message==='preview_cancelled')return;clearPreview();throw error;}
    });
  }
  const ready = perform(async () => { await loadList(); status.textContent = 'Vælg en artikel eller opret en kladde.'; });
  return { ready };
}
