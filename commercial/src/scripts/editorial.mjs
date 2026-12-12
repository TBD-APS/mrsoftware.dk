import { apiJson, ApiError } from './api.mjs';
import { prepareEditorialAction } from './editorial-publication.mjs';

const $ = id => document.getElementById('editorial-' + id);
const workspace = document.querySelector('[data-editorial]');
const baseline = JSON.parse(workspace.dataset.baseline);
const documentKey = JSON.parse(workspace.dataset.document);
const canPublish = workspace.dataset.canPublish === 'true';
const localeButtons = [...workspace.querySelectorAll('[data-locale]')];
const revisions = $('revisions');
const dialog = $('confirmation');
const review = $('review');
const localeNames = { da: 'Dansk', en: 'English' };
const messages = {
  sign_in_required: 'Log ind igen for at åbne den private forhåndsvisning.',
  forbidden: 'Din konto har ikke adgang til handlingen.',
  feature_disabled: 'Udgivelse er slået fra.',
  stale_version: 'Indholdet har ændret sig. Hent seneste og gennemgå revisionen igen.',
  stale_revision: 'En anden revision er nu valgt i CMS. Hent seneste.',
  approval_required: 'Revisionen skal godkendes. Hent seneste for at se dens status.',
  confirmation_expired: 'Bekræftelsen er udløbet. Hent seneste og gennemgå revisionen igen.',
  confirmation_invalid: 'Bekræftelsen gælder ikke længere. Hent seneste.',
  store_unavailable: 'CMS’et svarer ikke. Prøv igen om lidt.',
};
let locale = 'da';
let state;
let preview;
let working = false;
let requiresRefresh = false;
let intent;

const call = (action, args = {}) => apiJson('/api/cms/v1/' + action, { method: 'POST', body: { document: documentKey, ...args } });
const displayError = (element, error) => {
  element.textContent = error ? messages[error.code] ?? (error.status === 401 ? messages.sign_in_required : 'CMS’et kunne ikke gennemføre handlingen. Prøv igen.') : '';
  element.hidden = !error;
};
const actionFor = () => preview?.revision === state?.approvedRevision ? 'publish' : 'approve';

function controls() {
  $('refresh').disabled = working;
  for (const button of localeButtons) button.disabled = working;
  revisions.disabled = working || requiresRefresh;
  review.disabled = working || requiresRefresh;
  $('cancel').disabled = working;
  $('confirm').disabled = working;
  workspace.setAttribute('aria-busy', String(working));
}

async function run(task, onError = error => displayError($('error'), error)) {
  if (working) return;
  working = true;
  displayError($('error'));
  controls();
  try { await task(); } catch (error) { onError(error); }
  finally {
    working = false;
    controls();
  }
}

function node(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function changedFields(before, after) {
  return [
    ['Overskrift', before.heading, after.heading],
    ['Fremhævet tekst', before.emphasis, after.emphasis],
    ['Knaptekst', before.cta.label, after.cta.label],
    ['Knappens link', before.cta.path, after.cta.path],
  ].filter(([, old, next]) => old !== next);
}

function renderDiff(container, before, after, language) {
  const list = document.createElement('dl');
  for (const [label, old, next] of changedFields(before, after)) {
    const row = document.createElement('div');
    row.append(node('dt', label));
    for (const [caption, value] of [['Før', old], ['Efter', next]]) {
      const description = node('dd', '');
      const content = node('span', value);
      content.lang = language;
      description.append(node('small', caption), content);
      row.append(description);
    }
    list.append(row);
  }
  container.replaceChildren(list);
  return list.childElementCount > 0;
}

function renderCard(key, block, meta, empty) {
  const card = workspace.querySelector(`[data-card="${key}"]`);
  const hero = card.querySelector('[data-hero]');
  card.querySelector('[data-meta]').textContent = meta;
  const emptyState = card.querySelector('[data-empty]');
  emptyState.textContent = empty;
  emptyState.hidden = Boolean(block);
  hero.hidden = !block;
  if (!block) return;
  hero.lang = locale;
  const source = baseline[locale];
  for (const [field, value] of Object.entries({
    heading: block.heading, emphasis: block.emphasis, cta: block.cta.label, kicker: source.kicker, lead: source.lead,
  })) hero.querySelector(`[data-${field}]`).textContent = value;
  hero.querySelector('img').alt = source.imageAlt;
}

function updateLocaleStates(revisionPreview) {
  for (const button of localeButtons) {
    const badge = button.querySelector('[data-locale-state]');
    const language = button.dataset.locale;
    const rendered = revisionPreview?.locales.find(item => item.locale === language);
    if (!revisionPreview) {
      badge.hidden = true;
      button.removeAttribute('aria-description');
      continue;
    }
    const count = rendered?.proposed
      ? changedFields(rendered.published ?? baseline[language], rendered.proposed).length
      : null;
    const label = count === null ? 'Mangler' : count === 0 ? 'Uændret' : count === 1 ? '1 ændring' : `${count} ændringer`;
    badge.textContent = label;
    badge.dataset.state = count === null ? 'missing' : count ? 'changed' : 'unchanged';
    badge.hidden = false;
    button.setAttribute('aria-description', count === null ? 'Oversættelse mangler i revisionen' : label);
  }
}

function render() {
  const localized = preview?.locales.find(item => item.locale === locale);
  const current = localized?.published ?? baseline[locale];
  const proposal = localized?.proposed;
  const revision = preview?.revision;
  const published = revision && revision === state.publishedRevision;
  const approved = revision && revision === state.approvedRevision;
  const superseded = revision && state.draft && revision !== state.draft.info.id;
  $('live').href = locale === 'da' ? 'https://mrsoftware.dk/da/' : 'https://mrsoftware.dk/';
  for (const button of localeButtons) button.setAttribute('aria-pressed', String(locale === button.dataset.locale));
  updateLocaleStates(preview);
  renderCard('current', current, localized?.published ? 'Udgivet CMS-revision' : 'Grundtekst i denne version', '');
  renderCard('proposed', proposal, published ? 'Udgivet revision' : approved ? 'Godkendt revision' : 'Gemt kladde',
    revision ? `Revisionen mangler ${locale === 'da' ? 'dansk' : 'engelsk'} tekst.` : 'En gemt CMS-kladde vises her.');
  const changed = proposal && renderDiff($('diff'), current, proposal, locale);
  $('differences').hidden = !changed;
  $('revision-status').textContent = preview?.missingLocales.length
    ? 'Begge sprog skal være udfyldt før godkendelse.'
    : superseded ? 'En nyere kladde er gemt. Vælg seneste kladde for at godkende eller udgive.'
      : proposal && !changed ? 'Samme indhold i dette sprog.' : '';
  $('revision-id').textContent = revision ?? '';
  $('revision-id').hidden = !revision;
  review.hidden = !canPublish || !revision || Boolean(published) || Boolean(superseded) || Boolean(preview.missingLocales.length);
  review.textContent = actionFor() === 'publish' ? 'Udgiv revision' : 'Godkend revision';
  $('comparison').hidden = false;
}

async function inspect(revision) {
  $('comparison').hidden = true;
  updateLocaleStates(null);
  preview = revision ? await call('preview', { revision }) : null;
  if (preview && (preview.version !== state.version || preview.revision !== revision)) {
    requiresRefresh = true;
    throw new ApiError('', 409, 'stale_version');
  }
  render();
}

async function load(preferred = revisions.value) {
  $('comparison').hidden = true;
  updateLocaleStates(null);
  $('revision-select').hidden = true;
  requiresRefresh = true;
  state = await call('read');
  const choices = new Map();
  if (state.draft) choices.set(state.draft.info.id, 'Seneste kladde');
  if (state.approvedRevision) choices.set(state.approvedRevision, 'Godkendt revision');
  if (!choices.size && state.publishedRevision) choices.set(state.publishedRevision, 'Udgivet revision');
  revisions.replaceChildren(...Array.from(choices, ([id, label]) => new Option(label, id)));
  if (choices.has(preferred)) revisions.value = preferred;
  requiresRefresh = false;
  await inspect(revisions.value);
  $('revision-select').hidden = choices.size < 2;
}

async function prepare() {
  const action = actionFor();
  const args = { revision: preview.revision, expectedVersion: preview.version };
  const prepared = await prepareEditorialAction(call, action, args);
  const publish = action === 'publish';
  $('confirmation-title').textContent = publish ? 'Udgiv denne revision?' : 'Godkend denne revision?';
  $('confirmation-description').textContent = publish
    ? 'Bekræft for at gøre denne revision synlig på den offentlige forside.'
    : 'Bekræft for at godkende revisionen. Udgivelse bekræftes i næste trin.';
  $('confirmation-id').textContent = args.revision;
  $('confirmation-preview').replaceChildren(...prepared.preview.locales.map(({ locale, published, proposed }) => {
    const section = document.createElement('section');
    const title = node('p', `${proposed.heading} ${proposed.emphasis}`);
    title.lang = locale;
    const diff = document.createElement('div');
    diff.className = 'editorial-diff';
    const changed = renderDiff(diff, published ?? baseline[locale], proposed, locale);
    section.append(node('h3', localeNames[locale]), title, changed ? diff : node('p', 'Samme indhold i dette sprog.'));
    return section;
  }));
  displayError($('confirmation-error'));
  $('confirm').textContent = publish ? 'Bekræft udgivelse' : 'Bekræft godkendelse';
  intent = { action, body: prepared.body };
  dialog.showModal();
}

async function commit() {
  const { action, body } = intent;
  requiresRefresh = true;
  displayError($('confirmation-error'));
  await call(action, body);
  dialog.close();
  $('status').textContent = action === 'publish' ? 'Revisionen er udgivet.' : 'Revisionen er godkendt og klar til udgivelse.';
  await load(body.revision);
}

function refresh() {
  $('status').textContent = 'Henter revisioner…';
  return run(async () => {
    await load();
    $('status').textContent = '';
  }, error => {
    $('status').textContent = '';
    displayError($('error'), error);
  });
}

for (const button of localeButtons) button.addEventListener('click', () => {
  locale = button.dataset.locale;
  if (!$('comparison').hidden) render();
});
revisions.addEventListener('change', () => run(() => inspect(revisions.value)));
$('refresh').addEventListener('click', refresh);
review.addEventListener('click', async () => {
  await run(prepare, error => {
    if (error.status === 409) requiresRefresh = true;
    displayError($('error'), error);
  });
  if (dialog.open) $('cancel').focus();
});
$('cancel').addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (working) event.preventDefault(); });
dialog.addEventListener('close', () => { intent = undefined; });
$('confirmation-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!intent) return;
  run(commit, error => {
    // A lost response can be retried with the original confirmation and key.
    if (dialog.open && (!error.status || error.status >= 500)) {
      displayError($('confirmation-error'), error);
    } else {
      dialog.close();
      displayError($('error'), error);
    }
  });
});
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
refresh();
