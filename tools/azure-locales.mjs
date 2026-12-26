// Public languages on mrsoftware.dk. English stays at / and is x-default.
// Every other language uses a prefix: /da/, /sv/, /nb/, /de/, /fi/, /nl/.
export const publicLocales = Object.freeze(['en', 'da', 'sv', 'nb', 'de', 'fi', 'nl']);
export const defaultLocale = 'en';
export const prefixedLocales = Object.freeze(publicLocales.filter(locale => locale !== defaultLocale));
export const cmsLegacyLocales = Object.freeze(['da', 'en']);

export const localeNames = Object.freeze({
  en: 'English', da: 'Dansk', sv: 'Svenska', nb: 'Norsk bokmål', de: 'Deutsch', fi: 'Suomi', nl: 'Nederlands',
});
export const ogLocales = Object.freeze({
  en: 'en_GB', da: 'da_DK', sv: 'sv_SE', nb: 'nb_NO', de: 'de_DE', fi: 'fi_FI', nl: 'nl_NL',
});

export const isPublicLocale = locale => publicLocales.includes(locale);
export const localePrefix = locale => locale === defaultLocale ? '' : '/' + locale;
export const localeHome = locale => locale === defaultLocale ? '/' : '/' + locale + '/';
export const localeFolder = locale => locale === defaultLocale ? '' : locale + '/';
export const localeUrl = (locale, suffix = '') => localeHome(locale) + String(suffix).replace(/^\/+/, '');

const prefixPattern = prefixedLocales.join('|');
export const localePrefixPattern = new RegExp(`^/(${prefixPattern})(?=/|$)`);

export function localeFromPath(pathname) {
  const match = localePrefixPattern.exec(pathname);
  return match ? match[1] : defaultLocale;
}

export function stripLocalePrefix(pathname) {
  return pathname.replace(localePrefixPattern, '') || '/';
}

export const publicHomePaths = Object.freeze(publicLocales.map(locale => 'https://mrsoftware.dk' + localeHome(locale)));
export const languageList = publicLocales.join(', ');
