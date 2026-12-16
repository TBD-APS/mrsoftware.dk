import { el } from './sales/dom.mjs';

// The chat beside a picture: the person writes which picture they want, and the answer shows
// the pictures that are approved in Filey. Choosing one copies it into the CMS as a change
// that is saved and published like every other change on the page.
const firstShown = 4;
const problems = {
  pictures_unavailable: 'Filey did not answer. Nothing was changed. Try again in a moment.',
  pictures_not_connected: 'Filey is not connected to the CMS right now. You can still upload a picture.',
  picture_not_found: 'This picture is no longer approved in Filey. Ask again to see the ones that are.',
  media_unavailable: 'The picture could not be stored. Nothing was changed. Try again in a moment.',
  media_unsupported: 'The website cannot show this file. Choose another picture.',
  media_too_large: 'The picture is too large for the website. Pictures can be up to 10 MB.',
  feature_disabled: 'Draft editing is off. Check Feature flags for the current setting.',
  forbidden: 'Your account cannot change pictures here.',
};
const size = bytes => bytes < 1024 ** 2 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 ** 2).toFixed(1) + ' MB';
const day = value => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
const facts = picture => [picture.width && picture.height ? `${picture.width} × ${picture.height}` : null, size(picture.bytes), `approved ${day(picture.approvedAt)}`].filter(Boolean).join(' · ');

export function pictureAnswer({ words, match, items, total }) {
  const wish = `“${words.join(' ')}”`;
  if (match === 'wish') {
    return `I found ${total} approved ${total === 1 ? 'picture' : 'pictures'} for ${wish}.` +
      (total > items.length ? ` These are ${items.length} of them. Write more words to narrow it down.` : '');
  }
  if (!total) return 'No picture is approved in Filey yet. Approve one there, and ask again.';
  const missed = words.length ? `I found no approved picture for ${wish}. ` : '';
  if (match === 'part') return missed + (total === 1 ? 'This approved picture fits this part.' : 'These approved pictures fit this part.');
  return missed + (total === 1 ? 'This is the only approved picture.' : 'These are the newest approved pictures.');
}

export function pictureChat({ find, copy, onChosen }) {
  const log = el('div', { className: 'cms-chat-log', role: 'log', 'aria-label': 'Answers about pictures' });
  const input = el('input', { type: 'search', name: 'picture-wish', maxlength: 200, autocomplete: 'off', enterkeyhint: 'send' });
  const ask = el('button', { type: 'button', className: 'button secondary' }, 'Find pictures');
  const chat = el('div', { className: 'cms-chat' }, log,
    el('div', { className: 'cms-chat-form' }, el('label', { className: 'field' }, el('span', {}, 'Which picture do you want?'), input), ask));
  const say = (text, kind = 'is-answer') => {
    const message = el('p', { className: 'cms-chat-message ' + kind, tabindex: -1 }, text);
    log.append(message);
    return message;
  };
  const fail = (message, error) => {
    message.classList.add('is-problem');
    message.textContent = problems[error.code] ?? error.message;
  };
  let working = false;
  let chosen = null;
  let shown = null;

  // One question or one choice at a time. The controls always come back, also after an error.
  async function work(button, message, operation) {
    working = true;
    chat.setAttribute('aria-busy', 'true');
    button.setAttribute('aria-busy', 'true');
    const pressed = chat.contains(document.activeElement) && document.activeElement !== input;
    for (const control of chat.querySelectorAll('button')) control.disabled = true;
    try { await operation(); } catch (error) { fail(message, error); }
    finally {
      working = false;
      chat.removeAttribute('aria-busy');
      button.removeAttribute('aria-busy');
      for (const control of chat.querySelectorAll('button')) control.disabled = false;
      markChosen();
      // The button that was pressed may be gone or switched off. Reading goes on at the answer.
      if (pressed) message.focus({ preventScroll: true });
      (message.nextElementSibling ?? message).scrollIntoView({ block: 'nearest' });
    }
  }

  // Every card has the same button. Its name for a screen reader says which picture it is for.
  function label(button, text, name) {
    button.textContent = text;
    button.setAttribute('aria-label', `${text}: ${name}`);
  }

  function markChosen() {
    for (const card of shown?.querySelectorAll('[data-picture]') ?? []) {
      const button = card.querySelector('button');
      const isChosen = card.dataset.picture === chosen;
      card.classList.toggle('is-chosen', isChosen);
      if (button) { button.disabled = isChosen; label(button, isChosen ? 'Chosen' : 'Use this picture', card.dataset.name); }
    }
  }

  function card(picture) {
    const noPreview = () => el('span', { className: 'cms-chat-no-preview' }, 'No preview');
    const image = picture.preview
      ? el('img', { src: `/api/cms/v1/pictures/${encodeURIComponent(picture.id)}/preview`, alt: '', decoding: 'async' }) : noPreview();
    if (picture.preview) image.addEventListener('error', () => image.replaceWith(noPreview()), { once: true });
    const use = picture.tooLarge ? el('p', { className: 'field-help' }, 'Too large for the website. Pictures can be up to 10 MB.')
      : el('button', { type: 'button', className: 'button secondary' });
    if (!picture.tooLarge) label(use, 'Use this picture', picture.name);
    if (!picture.tooLarge) use.addEventListener('click', () => {
      if (working) return;
      const message = say(`Getting “${picture.name}” from Filey…`);
      void work(use, message, async () => {
        const { key } = await copy(picture.id);
        chosen = picture.id;
        onChosen({ name: picture.name, key });
        message.textContent = `“${picture.name}” is chosen. Check its description below, and save the draft to keep it.`;
      });
    });
    return el('li', { 'data-picture': picture.id, 'data-name': picture.name }, image, el('strong', {}, picture.name), el('span', { className: 'field-help' }, facts(picture)), use);
  }

  function send() {
    const asked = input.value;
    const wish = asked.replace(/\s+/gu, ' ').trim();
    if (working) return;
    if (!wish) { input.focus(); return; }
    // Only the newest answer keeps its pictures, so the next question stays close.
    shown?.remove();
    shown = null;
    say(wish, 'is-wish');
    const message = say('Looking in Filey…');
    void work(ask, message, async () => {
      const answer = await find(wish);
      message.textContent = pictureAnswer(answer);
      // The person may have started on the next question while Filey answered.
      if (input.value === asked) input.value = '';
      if (!answer.items.length) return;
      const list = el('ul', { className: 'cms-chat-pictures' }, ...answer.items.slice(0, firstShown).map(card));
      const rest = answer.items.slice(firstShown);
      shown = el('div', { className: 'cms-chat-results' }, list, rest.length
        ? el('button', { type: 'button', className: 'button secondary', onClick: event => {
          const added = rest.map(card);
          list.append(...added);
          markChosen();
          event.currentTarget.remove();
          added.map(item => item.querySelector('button')).find(Boolean)?.focus();
        } }, `Show ${rest.length} more`) : null);
      log.append(shown);
    });
  }

  ask.addEventListener('click', send);
  // The chat is inside the form that saves the draft. Enter here asks, it does not save.
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    send();
  });
  say('Write which picture you want, in Danish or English. You get the ones that are approved in Filey. New ones cannot be drawn here yet.');
  return { element: chat, forget() { chosen = null; markChosen(); } };
}
