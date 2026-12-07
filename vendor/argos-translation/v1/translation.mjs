const maximumRequestBytes = 65_536;

export class TranslationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const isLocale = value => value === 'da' || value === 'en';
const isText = (value, limit) => typeof value === 'string' && /\S/u.test(value) && [...value].length <= limit;

export function translationEndpoint(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('An HTTPS translation origin is required');
  }
  return `${url.origin}/v1/translate`;
}

export async function translateTexts({ origin, token, request = fetch }, { from, to, texts }) {
  if (!isLocale(from) || !isLocale(to) || from === to || !Array.isArray(texts) || texts.length < 1 ||
      texts.length > 128 || !texts.every(text => isText(text, 1200))) {
    throw new TranslationError('invalid_request');
  }
  const body = JSON.stringify({ from, to, texts });
  if (new TextEncoder().encode(body).length > maximumRequestBytes) {
    throw new TranslationError('invalid_request');
  }
  try {
    if (!token) throw new TranslationError('translation_unavailable');
    const response = await request(translationEndpoint(origin), {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body,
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
