// Argos translates the website's filled-in Danish text to English through the Platform CMS.
// Translating writes nothing: the editor fills the English fields, and the owner saves the draft.

// A translate request that never settles must not leave the editor locked. Cloudflare ends an answer
// after 100 s, so the editor gives up a little later.
export const translationWaitMs = 105_000;

// rows: the editor's fields as { locale, id, value }. A field with no Danish text keeps its English text.
export function websiteTranslationRequest(rows) {
  const danish = (Array.isArray(rows) ? rows : []).filter(row => row?.locale === 'da' && typeof row.value === 'string' && row.value.trim());
  return { ids: danish.map(row => row.id), body: { from: 'da', to: 'en', texts: danish.map(row => row.value) } };
}

// An answer counts only while the Danish text it was asked for is still the text on screen.
// Returns the English text per field id, or null when the answer cannot be used.
export function applyWebsiteTranslation(request, rows, answer) {
  const translations = answer?.translations;
  if (answer?.from !== 'da' || answer?.to !== 'en' || !Array.isArray(translations) ||
      translations.length !== request.ids.length || translations.some(text => typeof text !== 'string' || !text.trim())) return null;
  const danish = new Map((Array.isArray(rows) ? rows : []).filter(row => row?.locale === 'da').map(row => [row.id, row.value]));
  if (request.ids.some((id, index) => danish.get(id) !== request.body.texts[index])) return null;
  return new Map(request.ids.map((id, index) => [id, translations[index]]));
}
