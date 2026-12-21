const languages = [['da', 'Dansk'], ['en', 'English']];
const fieldPattern = /^cms_[2-9a-hjkmnp-tv-z]{8}$/;
const messages = {
  stale_installation: 'Siden er skiftet. Genindlæs, før du gemmer igen.',
  stale_version: 'Der er en nyere kladde. Genindlæs siden for at se den.',
  stale_catalogue: 'Felterne har ændret sig. Genindlæs siden, før du gemmer.',
  forbidden: 'Din konto kan ikke redigere denne tekst.',
  sign_in_required: 'Log ind for at se kladden.',
  request_too_large: 'Teksten er for lang. Gør den kortere, og gem igen.',
};

export function roomTexts(record) {
  const saved = record?.draft?.content?.catalogueVersion === record?.catalogueVersion ? record.draft.content : null;
  return (Array.isArray(record?.fields) ? record.fields : []).flatMap(field => {
    if (field?.kind !== 'plain' || !fieldPattern.test(field.id || '')) return [];
    const maxLength = Number.isInteger(field.maxLength) && field.maxLength > 0 && field.maxLength <= 1200 ? field.maxLength : 1200;
    const label = typeof field.label === 'string' && field.label.trim() ? field.label.trim() : 'Tekst';
    return [{
      id: field.id, label, maxLength,
      values: Object.fromEntries(languages.map(([locale]) => {
        const draft = saved?.[locale]?.fields?.[field.id]?.text;
        const fallback = field.defaults?.[locale]?.text;
        return [locale, typeof draft === 'string' ? draft : typeof fallback === 'string' ? fallback : ''];
      })),
    }];
  });
}

export function roomDraftContent(catalogueVersion, texts, values) {
  const content = { schemaVersion: 'v2', catalogueVersion };
  for (const [locale] of languages) {
    content[locale] = { fields: {} };
    for (const text of texts) content[locale].fields[text.id] = { kind: 'plain', text: String(values?.[text.id]?.[locale] ?? '') };
  }
  return content;
}

// The hosted catalogue edits the headline and the lead. The other hero lines
// stay the reviewed storefront defaults, and the action is not a link.
const roomHeroFields = { headline: 'cms_2b3zvb6f', lead: 'cms_a6d8pmjn' };
const roomHeroFixed = {
  da: { eyebrow: 'Kompakt. Enkel. Klar.', body: 'Find din favorit blandt vores to modeller.', action: 'Se blenderne' },
  en: { eyebrow: 'Compact. Simple. Ready.', body: 'Find your favourite from our two models.', action: 'See the blenders' },
};

export function roomPreviewCopy(texts, values, locale) {
  const typed = id => {
    const value = values?.[id]?.[locale];
    if (typeof value === 'string') return value;
    const field = Array.isArray(texts) ? texts.find(item => item.id === id) : undefined;
    const fallback = field?.values?.[locale];
    return typeof fallback === 'string' ? fallback : '';
  };
  const fixed = roomHeroFixed[locale] ?? roomHeroFixed.da;
  return {
    eyebrow: fixed.eyebrow,
    headline: typed(roomHeroFields.headline),
    lead: typed(roomHeroFields.lead),
    body: fixed.body,
    action: fixed.action,
  };
}

function boot() {
  const form = document.getElementById('cms-draft');
  const fields = document.getElementById('cms-fields');
  const status = document.getElementById('cms-status');
  const failure = document.getElementById('cms-error');
  const signIn = document.getElementById('cms-signin');
  const save = document.getElementById('cms-save');
  const preview = document.getElementById('cms-preview');
  const main = document.getElementById('main');
  let context, record, texts = [], pending;

  function fail(code) {
    failure.hidden = false;
    failure.textContent = messages[code] || 'Kladden kunne ikke hentes eller gemmes. Prøv igen om lidt.';
    signIn.hidden = code !== 'sign_in_required';
    status.textContent = '';
  }

  async function call(operation, body) {
    const response = await fetch('/api/cms/room/' + operation, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'MRSoftware' },
      body: JSON.stringify(body),
    });
    let result = null;
    try { result = await response.json(); } catch { result = null; }
    if (!response.ok) throw new Error(result?.error?.code || 'platform_unavailable');
    return result;
  }

  function currentValues() {
    return Object.fromEntries(texts.map(text => [text.id, Object.fromEntries(languages.map(([locale]) => {
      const input = form.querySelector(`[data-field="${text.id}"][data-locale="${locale}"]`);
      return [locale, input?.value ?? ''];
    }))]));
  }

  function paint() {
    const values = currentValues();
    for (const [locale] of languages) {
      const copy = roomPreviewCopy(texts, values, locale);
      for (const part of Object.keys(copy)) {
        const node = preview.querySelector(`[data-preview="${part}"][data-locale="${locale}"]`);
        if (node) node.textContent = copy[part];
      }
    }
  }

  function activate(locale) {
    for (const hero of preview.querySelectorAll('.hero')) hero.classList.toggle('is-active', hero.lang === locale);
  }

  function show(info) {
    context = info.context;
    record = info.record;
    texts = roomTexts(record);
    fields.replaceChildren();
    if (!texts.length) {
      status.textContent = 'Der er ingen tekst at redigere.';
      form.hidden = true;
      preview.hidden = true;
      return;
    }
    for (const text of texts) {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = text.label;
      group.append(legend);
      for (const [locale, language] of languages) {
        const label = document.createElement('label');
        label.textContent = language;
        const input = document.createElement('textarea');
        input.maxLength = text.maxLength;
        input.lang = locale;
        input.dataset.field = text.id;
        input.dataset.locale = locale;
        input.value = text.values[locale];
        input.disabled = !info.canEdit;
        input.addEventListener('focus', () => activate(locale));
        input.addEventListener('input', () => {
          activate(locale);
          paint();
        });
        label.append(input);
        group.append(label);
      }
      fields.append(group);
    }
    save.disabled = !info.canEdit;
    form.hidden = false;
    preview.hidden = false;
    activate('da');
    paint();
    status.textContent = info.canEdit ? '' : 'Du kan se teksten, men ikke gemme den.';
    failure.hidden = true;
    signIn.hidden = true;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!context || !record || save.disabled) return;
    const content = roomDraftContent(context.catalogueVersion, texts, currentValues());
    const signature = JSON.stringify(content);
    if (pending?.signature !== signature) pending = { signature, id: crypto.randomUUID() };
    save.disabled = true;
    main.setAttribute('aria-busy', 'true');
    status.textContent = 'Gemmer…';
    failure.hidden = true;
    try {
      const saved = pending.result ?? await call('draft', {
        context, document: 'page-room-home', content, expectedVersion: record.version, idempotencyKey: pending.id,
      });
      if (typeof saved?.version !== 'string' || typeof saved?.revision !== 'string') throw new Error('platform_unavailable');
      pending.result = saved;
      record = { ...record, version: saved.version };
      pending = null;
      status.textContent = 'Gemt. Den offentlige side er uændret.';
    } catch (error) {
      fail(error.message);
    } finally {
      save.disabled = false;
      main.setAttribute('aria-busy', 'false');
    }
  });

  main.setAttribute('aria-busy', 'true');
  call('open', {}).then(show).catch(error => fail(error.message)).finally(() => main.setAttribute('aria-busy', 'false'));
}

if (typeof document !== 'undefined') boot();
