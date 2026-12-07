// The platform supplies a private HTTP service binding.
const url = 'https://translation.boney.internal/v1/translate';
const maximumRequestBytes = 65_536;

export class TranslationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const isLocale = value => value === 'da' || value === 'en';
const isText = (value, limit) => typeof value === 'string' && /\S/u.test(value) && [...value].length <= limit;

export async function translateTexts(service, { from, to, texts }) {
  if (!isLocale(from) || !isLocale(to) || from === to || !Array.isArray(texts) || texts.length < 1 ||
      texts.length > 128 || !texts.every(text => isText(text, 1200))) {
    throw new TranslationError('invalid_request');
  }
  const body = JSON.stringify({ from, to, texts });
  if (new TextEncoder().encode(body).length > maximumRequestBytes) {
    throw new TranslationError('invalid_request');
  }
  try {
    const response = await service.fetch(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(25_000),
      headers: { 'Content-Type': 'application/json' }, body,
    });
    if (!response.ok) throw new TranslationError('translation_unavailable');
    const { translations } = await response.json();
    if (!Array.isArray(translations) || translations.length !== texts.length ||
        !translations.every(translation => isText(translation, 2400))) {
      throw new TranslationError('translation_unavailable');
    }
    return translations;
  } catch {
    throw new TranslationError('translation_unavailable');
  }
}
