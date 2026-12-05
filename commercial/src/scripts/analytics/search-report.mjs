const numbers = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 2 });
const dates = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const site = 'https://mrsoftware.dk';
const pageNames = new Map([
  ['/da/products/shippy/', 'Shippy på dansk'], ['/products/shippy/', 'Shippy på engelsk'],
  ['/da/products/workslip/', 'Workslip på dansk'], ['/da/stories/the-shipment/', 'Den danske forsendelseshistorie'],
  ['/da/demo/shippy/', 'Den danske Shippy-demo'],
]);
export const metric = value => value == null ? 'Ikke oplyst' : numbers.format(value);
export const periodLabel = row => `${dates.format(new Date(row.start + 'T00:00:00Z'))} – ${dates.format(new Date(row.end + 'T00:00:00Z'))}`;
export const periodDays = row => (Date.parse(row.end) - Date.parse(row.start)) / 86400000 + 1;
export function subjectLabel(row) {
  if (row.scope === 'domain') return 'Hele mrsoftware.dk';
  if (row.scope === 'query') return row.subject;
  const path = row.subject.startsWith(site + '/') ? row.subject.slice(site.length) : row.subject;
  return pageNames.get(path) ?? path;
}
export function reportLink(row) {
  const parameters = new URLSearchParams({ resource_id: 'sc-domain:mrsoftware.dk', start_date: row.start.replaceAll('-', ''), end_date: row.end.replaceAll('-', ''), breakdown: row.scope === 'page' ? 'query' : 'page' });
  if (row.scope === 'page') parameters.set('page', '!' + row.subject);
  return 'https://search.google.com/search-console/performance/search-analytics?' + parameters;
}
const normalize = text => text.toLocaleLowerCase('da-DK').normalize('NFKC')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
  .replace(/\bhjemme side/g, 'hjemmeside').replace(/\bsøge ord/g, 'søgeord').replace(/\bklik rate/g, 'klikrate');
const queryTerms = /søgeord|søgeudtryk|søgning|søger på|søgte|forespørgsl|brand|firmanavn|virksomhedsnavn|navnevariant|keyword/;
const unknownQuery = 'Rapportens søgeord gælder hele domænet. Den indeholder ingen søgeord knyttet til denne side.';
const comparisonMeasures = [
  { pattern: /klikrate|klikprocent|ctr/, field: 'ctr', label: '% i klikrate' },
  { pattern: /placering|position|rang/, field: 'position', label: 'i gennemsnitlig placering' },
  { pattern: /visning|eksponering|impression/, field: 'impressions', label: 'visninger' },
];
function measures(row, question) {
  const name = subjectLabel(row);
  if (row.clicks == null) return `${name} har ingen målt række i perioden.`;
  const fields = [];
  if (/klik(?!rate)|click/.test(question)) fields.push(`${metric(row.clicks)} klik`);
  if (/visning|eksponering|impression|vist/.test(question)) fields.push(`${metric(row.impressions)} visninger`);
  if (/ctr|klikrate|klikprocent/.test(question)) {
    const rate = row.ctr ?? (row.impressions > 0 ? 100 * row.clicks / row.impressions : null);
    fields.push(rate == null ? 'ukendt klikrate' : `en klikrate på ${metric(rate)} %`);
  }
  if (/position|placering|rang/.test(question)) fields.push(row.position == null ? 'ukendt gennemsnitlig placering' : `en gennemsnitlig placering på ${metric(row.position)}`);
  return `${name} havde ${fields.length ? fields.join(' og ') : `${metric(row.clicks)} klik og ${metric(row.impressions)} visninger`}.`;
}
function pagePaths(phrase) {
  const paths = [];
  if (/workslip/.test(phrase)) paths.push('/da/products/workslip/');
  if (/roady/.test(phrase)) paths.push('/da/products/roady/');
  if (/historie|story|the shipment/.test(phrase)) paths.push('/da/stories/the-shipment/');
  if (/demo/.test(phrase)) paths.push('/da/demo/shippy/');
  if (/shippy/.test(phrase) && !/historie|story|demo/.test(phrase)) {
    const english = /engelsk|english/.test(phrase);
    if (!english || /dansk|danish|begge/.test(phrase)) paths.push('/da/products/shippy/');
    if (english || /begge/.test(phrase)) paths.push('/products/shippy/');
  }
  return paths;
}
// All answers use only the selected dated report. No question, recording or report is sent to a model service.
export function answerQuestion(question, rows, history = []) {
  if (!rows.length) return 'Der er endnu ingen gemt Search Console-måling.';
  const phrase = normalize(question);
  const queries = rows.filter(row => row.scope === 'query');
  const domain = rows.find(row => row.scope === 'domain');
  const paths = pagePaths(phrase);
  const specific = queries.filter(row => question.toLowerCase().includes(`“${row.subject}”`) || question.toLowerCase().includes(`"${row.subject}"`) || phrase === normalize(row.subject) || phrase.includes('søgeordet ' + normalize(row.subject)));
  if (/booking|booket|bookede|konverter|henvendels|omsætning|kunder fik/.test(phrase)) return 'Search Console måler klik i Google. Rapporten oplyser ingen kvalificerede demo-henvendelser eller bookinger.';
  if (/fremgang|udvikling|forbedr|før og efter|siden udgivelsen|vækst|stigning|ændring|vokset|faldet|steget|forrige|sidste periode/.test(phrase)) {
    const earlier = history.find(row => row.end < rows[0].start);
    if (!earlier) return 'Her er kun én måleperiode. En ændring kræver en sammenlignelig måling fra en anden periode.';
    if (queryTerms.test(phrase) && !specific.length) return 'Søgeordene er et udvalg for hele domænet. Rapporten oplyser ingen samlet udvikling for disse søgninger.';
    const targets = specific.length ? specific : paths.length ? rows.filter(row => row.scope === 'page' && paths.includes(row.subject.slice(site.length))) : domain ? [domain] : [];
    if (!targets.length) return 'Den valgte side er ikke målt i begge perioder.';
    const { field, label } = comparisonMeasures.find(measure => measure.pattern.test(phrase)) ?? { field: 'clicks', label: 'klik' };
    return targets.map(now => {
      const before = history.find(row => row.start === earlier.start && row.end === earlier.end && row.scope === now.scope && row.subject === now.subject);
      if (before?.[field] == null || now[field] == null) return `${subjectLabel(now)} mangler målinger i en af perioderne.`;
      const comparison = `${subjectLabel(now)} havde ${metric(before[field])} ${label} i perioden ${periodLabel(before)} og ${metric(now[field])} ${label} i perioden ${periodLabel(now)}.`;
      if (field === 'ctr' || field === 'position') return comparison;
      return comparison + ` Det svarer til ${metric(before[field] / periodDays(before))} og ${metric(now[field] / periodDays(now))} ${label} pr. dag.`;
    }).join(' ');
  }
  if (/hvornår|hvilken periode|hvilke datoer|hvor mange dage|hvilken dato/.test(phrase)) return `Målingen dækker ${periodLabel(rows[0])}, i alt ${periodDays(rows[0])} dage.`;
  if (specific.length) return specific.map(row => 'På hele domænet gælder følgende for søgeordet. ' + measures(row, phrase)).join(' ');
  if (queryTerms.test(phrase)) {
    if (paths.length) return unknownQuery;
    if (/uden|ikke brand|non brand/.test(phrase)) return 'Rapporten indeholder udvalgte søgeord. Det samlede antal klik og visninger fra søgninger uden virksomheds- eller produktnavne er ukendt.';
    const named = queries.filter(row => normalize(row.subject).replaceAll(' ', '') === 'mrsoftware');
    if (/firmanavn|virksomhedsnavn|navnevariant|brand/.test(phrase) && named.length) {
      if (named.some(row => row.clicks == null)) return 'Det samlede antal klik for de viste varianter af MR Software er ukendt, fordi nogle klikmålinger mangler.';
      return `De viste varianter af MR Software gav tilsammen ${metric(named.reduce((sum, row) => sum + row.clicks, 0))} klik på hele domænet.`;
    }
    if (!queries.length) return 'Der er ingen søgeord i denne måling.';
    const ranked = [...queries].sort((a,b) => /visning|eksponering/.test(phrase) ? b.impressions - a.impressions : b.clicks - a.clicks);
    return 'På hele domænet omfatter målingen ' + ranked.slice(0, 5).map(row => `“${row.subject}” (${metric(row.clicks)} klik, ${metric(row.impressions)} visninger)`).join(', ') + '.';
  }
  if (!paths.length && /side/.test(phrase) && /flest|bedst|mest|top/.test(phrase)) {
    const field = /visning|eksponering/.test(phrase) ? 'impressions' : 'clicks';
    const pages = rows.filter(row => row.scope === 'page' && row[field] != null);
    if (!pages.length) return 'Rapporten indeholder ingen målte sider.';
    const max = Math.max(...pages.map(row => row[field]));
    const best = pages.filter(row => row[field] === max);
    return 'Blandt de viste sider havde ' + best.map(subjectLabel).join(', ') + ` flest ${field === 'impressions' ? 'visninger' : 'klik'} (${metric(max)}).`;
  }
  if (paths.length) return paths.map(path => {
    const subject = site + path;
    const row = rows.find(item => item.scope === 'page' && item.subject === subject);
    return row ? measures(row, phrase) : `Der er ingen måling for ${pageNames.get(path) ?? path} i denne rapport.`;
  }).join(' ');
  if (/hele|domæn|hjemmesid|website|mrsoftware|mr software|samlet|i alt|overblik/.test(phrase) && domain) return measures(domain, phrase);
  if (/klik|visning|position|placering|klikrate|ctr/.test(phrase) && /hvor mange|hvad er|hvad var|hvilken/.test(phrase) && domain && !/side|produkt/.test(phrase)) return measures(domain, phrase);
  return 'Jeg kan slå sider, søgeord, klik, visninger, klikrate og placering op i målingen. Spørg fx “Hvor mange visninger fik Shippy på dansk?”';
}
