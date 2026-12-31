import { ApiError } from './api.mjs';
import { prepareEditorialAction } from './editorial-publication.mjs';

export const withdrawChoice = 'withdraw';

const wasWithdrawn = (record, revision) =>
  (record?.audit ?? []).some(item => item.action === 'withdraw' && item.revision === revision);

// The server withdraws a revision for good: it can be neither approved nor put back.
export const isWithdrawnDraft = record => Boolean(record?.draft) && wasWithdrawn(record, record.draft.info.id);

// The publications a publisher can put back, newest first. The server accepts a
// revision that was published, was never withdrawn and is not the one now on the
// site, and only while something is published. `read` returns the latest 50 audit
// entries, so older publications are not offered.
export function earlierPublications(record) {
  if (!record?.publishedRevision) return [];
  const latest = new Map();
  for (const { action, revision, at } of record.audit ?? []) {
    if (action !== 'publish' || revision === record.publishedRevision || wasWithdrawn(record, revision)) continue;
    // A Map keeps the place of the first insert, so a revision published again moves to the end.
    latest.delete(revision);
    latest.set(revision, at);
  }
  return Array.from(latest, ([revision, at]) => ({ revision, at })).reverse();
}

const blockTexts = block => block?.kind === 'hero'
  ? [['Overskrift', block.heading], ['Fremhævet tekst', block.emphasis], ['Knaptekst', block.cta.label], ['Knappens link', block.cta.path]]
  : block?.kind === 'story'
    ? [['Overskrift', block.heading], ['Brødtekst', block.body], ['Linktekst', block.link?.label], ['Link', block.link?.path], ['Billedbeskrivelse', block.media?.alt]]
    : [];

// What differs between two hero or story blocks, as [label, before, after].
export function blockChanges(published, proposed) {
  const before = new Map(blockTexts(published));
  return blockTexts(proposed).flatMap(([label, text]) =>
    (before.get(label) ?? '') === (text ?? '') ? [] : [[label, before.get(label) ?? '', text ?? '']]);
}

// The request body for the choice in the picker. The published revision guards
// both operations: the server refuses them when the site has changed since.
export function historyAction(record, choice, reason) {
  const guard = { expectedVersion: record.version, expectedPublishedRevision: record.publishedRevision, reason };
  return choice === withdrawChoice
    ? { action: 'withdraw', args: guard }
    : { action: 'rollback', args: { revision: choice, ...guard } };
}

const published = new Intl.DateTimeFormat('da-DK', { dateStyle: 'long', timeStyle: 'short' });
const messages = {
  stale: 'Indholdet har ændret sig. Gennemgå den nye forhåndsvisning.',
  retry: 'Handlingen kunne ikke bekræftes. Prøv igen.',
  reason: 'Skriv en kort begrundelse uden tegnene < og >.',
  failed: 'Handlingen kunne ikke gennemføres.',
};

// The dialog where a publisher puts an earlier publication back or takes the
// entry off the site. `call(entry, action, args)` reaches the CMS API,
// `changes(record, preview, withdrawing)` renders the difference from the site.
export function mountEarlierVersions(dialog, { call, changes, done, failed }) {
  const form = dialog.querySelector('form');
  const choice = dialog.querySelector('select');
  const reason = dialog.querySelector('input');
  const difference = dialog.querySelector('[data-history-changes]');
  const note = dialog.querySelector('[data-history-note]');
  const error = dialog.querySelector('[role="alert"]');
  const confirm = dialog.querySelector('[type="submit"]');
  const cancel = dialog.querySelector('[data-close-dialog]');
  let current;
  let shown;
  let working = false;
  let request;

  function showError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }

  function controls() {
    choice.disabled = reason.disabled = cancel.disabled = working;
    confirm.disabled = working || shown !== choice.value;
  }

  function giveUp(message) {
    dialog.close();
    failed(message);
  }

  async function show() {
    const { entry, record } = current;
    const selected = choice.value;
    const withdrawing = selected === withdrawChoice;
    shown = request = undefined;
    showError();
    confirm.textContent = withdrawing ? 'Tag denne del af siden' : 'Sæt denne version tilbage';
    note.textContent = withdrawing
      ? 'Siden viser grundteksten, indtil en ny kladde er udgivet. Den version, der tages af, kan ikke sættes tilbage senere.'
      : 'Billeder og film fra versionen følger med. Din nyeste kladde bliver liggende.';
    difference.replaceChildren('Henter ændringer…');
    controls();
    try {
      const revision = withdrawing ? record.publishedRevision : selected;
      const preview = await call(entry, 'preview', { revision });
      if (current?.record !== record || choice.value !== selected) return;
      if (preview.version !== record.version || preview.revision !== revision) throw new ApiError('', 409, 'stale_version');
      difference.replaceChildren(changes(record, preview, withdrawing));
      difference.scrollTop = 0;
      shown = selected;
      controls();
    } catch (failure) {
      if (current?.record !== record || choice.value !== selected) return;
      if (failure.status === 409) giveUp(messages.stale);
      else difference.replaceChildren('Ændringerne kunne ikke hentes. Luk vinduet, og prøv igen.');
    }
  }

  choice.addEventListener('change', show);
  reason.addEventListener('input', () => { request = undefined; });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  dialog.addEventListener('close', () => { current = shown = request = undefined; });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!current || working || shown !== choice.value) return;
    const { entry, record } = current;
    const text = reason.value.trim();
    if (!text || /[<>\p{Cc}]/u.test(text)) { showError(messages.reason); return; }
    const { action, args } = historyAction(record, shown, text);
    working = true;
    showError();
    controls();
    try {
      // The server answers the first call with what it would do and a token for
      // exactly that. A lost response repeats the same confirmed request.
      if (!request) {
        const prepared = await prepareEditorialAction((name, body) => call(entry, name, body), action, args);
        if (prepared.preview.publishedRevision !== record.publishedRevision || prepared.preview.reason !== text) {
          throw new ApiError('', 409, 'stale_version');
        }
        request = prepared.body;
      }
      const result = await call(entry, action, request);
      if (result.publishedRevision !== (action === 'withdraw' ? null : args.revision)) throw new ApiError('', 409, 'stale_version');
      dialog.close();
      done(action);
    } catch (failure) {
      if (!failure.status || failure.status >= 500) showError(messages.retry);
      else if (failure.code === 'invalid_request') showError(messages.reason);
      else giveUp(failure.status === 409 ? messages.stale : messages.failed);
    } finally {
      working = false;
      if (dialog.open) controls();
    }
  });

  return function open(entry, record) {
    const earlier = earlierPublications(record);
    current = { entry, record };
    choice.replaceChildren(
      ...earlier.map(({ revision, at }) => new Option('Udgivet ' + published.format(new Date(at)), revision)),
      new Option('Grundteksten – tag denne del af siden', withdrawChoice),
    );
    reason.value = '';
    dialog.showModal();
    show();
  };
}
