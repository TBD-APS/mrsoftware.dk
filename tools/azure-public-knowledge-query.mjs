// Pure public-knowledge v1 selector. No network, runtime settings or website imports.
export const knowledgeLocales = Object.freeze(['da','en']);
export const knowledgeProductIds = Object.freeze(['tradey','producey','shippy','roady']);
const ordinal = (a,b) => a < b ? -1 : a > b ? 1 : 0;

// Deterministic extractive retrieval. Known intent aliases choose public sections;
// meaningful lexical overlap ranks details. These are never generated claims.
const normalize = s => s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replaceAll('\u00f8','o').replaceAll('\u00e6','ae');
const tokens = s => normalize(s).match(/[\p{L}\p{N}]+/gu)??[];
const stop = new Set(('mr software hvad hvem hvordan hvor hvilke hvilken har have has er det den der jeg I i vi vores jeres jer dig du kan skal vil gerne med til fra for som og eller af pa en et man om hjaelp what who how where which is are the a an can could do does it that this for of with to in and or your you we me us please help tell about our difference different versus compared vs adskiller forskel sammenlign produkt produkter product products make laver').toLowerCase().split(' '));
// Match explicit normalized intent forms, not arbitrary prefixes of public words.
const aliases={
  team:['team','teams','hold','holdet','medarbejder','medarbejdere','medarbejderne','employee','employees','people','person','personer','personens','rasmus','mahad','william','arkitektur','architecture','stifter','grundlaegger','founder','founded','foundedby'],
  founder:['stifter','stifterne','stiftede','stiftet','grundlaegger','grundlaeggere','grundlaeggerne','grundlagt','founder','founders','founded','founding'],
  legal:['adresse','adressen','address','addresses','cvr','vat','registration','registreret','registrering','aarhus','companynumber','legal','juridisk','virksomhedsform'],
  price:['pris','prisen','priser','priserne','price','prices','pricing','koster','cost','costs','betaling','subscription','subscriptions','abonnement','abonnementer','pricepoint','prispunkt'],
  demo:['demo','demoer','book','booker','booking','demonstration','praesentation'],
  contact:['kontakt','kontakten','kontakter','kontakte','contact','contacts','contacting','email','emails','mail','support','kundeservice','telefon','phone','whatsapp','reach','ring','ringe','snakke'],
  start:['start','starter','started','starting','starte','komme','kommer','gang','onboarding','implementering','implementation','kom','installer','install'],
  audience:['audience','target','malgruppe','malgruppen','virksomheder','brancher','industry','industries','intended','tiltænkt'],
  features:['feature','features','funktion','funktioner','funktionerne','kan','capabilities','benefits','mulighed','muligheder'],
  comparison:['compare','comparison','difference','different','versus','vs','forskel','forskellen','adskiller','sammenlign'],
  products:['produkt','produkter','produktet','produkterne','product','products','vaerktoj','vaerktojer','tools','tilbyder','offer','offers','laver','make'],
  company:['mr','software','firma','firmaet','virksomhed','virksomheden','virksomheder','company','business','services','ydelser','automatiser','automatisering','automation','integrer','integration','integrations','integrationer','workflow','workflows','arbejdsgang','arbejdsgange','supplychain','logistik','logistics'],
  tracking:['tracking','track','spor','spore','sporer','sporing','trackingmap','kort','map','forsendelse','forsendelser','shipment','shipments','container','containers','undervejs','position','ordrestatus'],
  example:['case','cases','kunde','kunden','kunder','kundecase','kundecases','customer','customers','reference','references','referencer','erfaring','erfaringer','experience','eksempel','eksempler','example','examples','bevis','proof','resultater','results'],
};
const matches = (words, terms) => words.some(word=>terms.some(term=>word===normalize(term)));
const has=(words,key)=>matches(words,aliases[key]);
// Topics not in this published corpus must never be inferred from product mentions.
const forbidden = /\b(?:password|adgangskode|kodeord(?:et|ene)?s?(?=\b)|hemmelig|(?:client)?secret(?:s)?(?:key|value|store|manager|token|credential)?s?(?=\b)|api[\s_-]*key|(?:access|refresh|auth|authorization|bearer|session|api)?token(?:s|key(?:s)?|secret(?:s)?|value(?:s)?|credential(?:s)?)?(?=\b)|private(?=\b)|privat(?:e|s)?(?=\b)|private(?:key|data|database|customerdata|credential|document|account|information|profile)(?:s)?(?=\b)|privat(?:nogle|data|database|kundedata|oplysning|dokument|konto|kode)\w*|privat(?:kunde|person)(?:r|rs|rne|rnes|n|ns|er|ers|erne|ernes|en|ens)?[\s_-]+(?:data|navn|oplysning|adresse|email|telefon)\w*|intern(?:e|t|al|ally|als)?(?=\b)|confidential|budget|revenue|omsaetning|profit|overskud|salar(?:y|ies)|lon(?:n(?:en|ene|erne)?|ning(?:en|er|erne)?|niveau(?:et|er|erne)?|udgift(?:en|er|erne)?|forhold(?:et|ene)?|data(?:ene)?|modtager(?:en|e|ne)?|sum(?:men|mer|merne)?)?s?(?=\b)|stockprice|stock\s*price|investor|investment|funding|fundraise|omsat|konkurrent|competitor|sla(?=\b)|a?abningstid|opening\s*hours|support\s*hours|phone\s*number|telefonnummer|live\s*order|actual\s*order|ordrestatus\s*\d|order\s*\d|customer\s*data|kundedata)\w*/u;
const unsupported = /\b(?:weather|vejr|recipe|opskrift|president|praesident|bitcoin|crypto|cryptocurrency|politics|politik|diagnos|medicin|medicine|restaurant|hotel|flight|flybillet|bank|bankkonto|password|adgangskode)\w*/u;
const exactProduct = (words) => knowledgeProductIds.filter(id=>words.includes(id));
// Normalize exact e-ending nouns used in published DA product text or the reference intent.
// A generic er→e rule would conflate unrelated terms (and even English words).
const danishNoun = /^(aftale|avance|afvigelse|forsendelse|indkobsordre|kunde|leverance|modtagelse|ordre|ordrekladde|reference|vare|varemodtagelse)(?:n|ns|r|rs|rne|rnes|s)?$/u;
const comparable = word => word.match(danishNoun)?.[1] ?? (word.length>5?word.replace(/(?:ernes|erne|eren|ene|ing|ers|er|es|en|et|s)$/u,''):word);
function lexical(query,section){
  const sought=[...new Set(query.filter(w=>w.length>=3&&!stop.has(w)&&!knowledgeProductIds.includes(w)).map(comparable))];
  const title=new Set(tokens(section.title).map(comparable));
  const text=new Set(tokens(section.text).map(comparable));
  const found=sought.filter(w=>title.has(w)||text.has(w));
  return {hits:found.length,score:found.reduce((sum,w)=>sum+(title.has(w)?3:1),0)};
}
// Unicode default-ignorables include non-Cf Hangul fillers, variation selectors,
// and supplementary tag characters. Cf additionally includes visible format controls.
export const hasInvisiblePublicQueryCharacters = question =>
  typeof question==='string' && /[\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(question);
// A trailing decimal identifier does not change the meaning of an already
// recognized restricted noun. This is only policy input, never retrieval input.
const sensitiveNounTokens = question => tokens(question).map(word=>word.replace(/\p{Nd}+$/u,''));
// Deny complete normalized Danish tokens ending in a budget or an explicit
// employee-wage or credential compound, including compound prefixes.
// Wage prefixes are the finite reviewed role and compensation types, not all jobs.
// Never use a generic *lon/loen suffix: ballon and unrelated words remain eligible.
// Missing lexical variants are not a privacy boundary; only approved public
// source excerpts can be returned. This guard is not semantic classification.
// This bounded public-only policy is not a general Danish privacy classifier.
// Prefixes use the very same Unicode letter/number alphabet as tokens().
const privateDanishCompound = /^(?:[\p{L}\p{N}]+budget(?:tet|ter|terne)?s?|[\p{L}\p{N}]+(?:kodeord(?:et|ene)?s?|password(?:et|ene)?s?|adgangskode(?:n|r|rne)?s?)|[\p{L}\p{N}]+passwords?(?:polic(?:y|ies)|manager(?:s)?|list(?:s)?|database(?:s)?|hash(?:es)?)|[\p{L}\p{N}]+(?:passwords?|adgangskodes?)(?:politik(?:ken|ker|kerne)?|liste(?:n|r|rne)?|database(?:n|r|rne)?|hash(?:en|e|ene)?)s?|[\p{L}\p{N}]*kodeords?(?:politik(?:ken|ker|kerne)?|liste(?:n|r|rne)?|database(?:n|r|rne)?|hash(?:en|e|ene)?)s?|[\p{L}\p{N}]*(?:(?:medarbejder(?:s|ens|e|es|ne|nes)?|chef(?:s|ens|er|ers|erne|ernes)?|direktor(?:s|ens|er|ers|erne|ernes)?|leder(?:s|ens|e|es|ne|nes)?|ledelses?|ansat(?:te)?s?|(?:ceo|cto|cfo)s?|bestyrelses?|praktikants?|elevs?|trainees?|studentermedhjaelpers?|konsulents?|udviklers?|programmors?|saelgers?|grund|start|maa?neds|a?ars|time|brutto|netto|minimums?|maksimums?|gennemsnits)loe?n(?:n(?:en|er|erne|ene)?|ning(?:en|er|erne)?|niveau(?:et|er|erne)?|udgift(?:en|er|erne)?|forhold(?:et|ene)?|data(?:ene)?|modtager(?:en|e|ne)?|sum(?:men|mer|merne)?)?s?|kundes?adgangskode(?:n|r|rne)?s?))$/u;
export const hasRestrictedDanishCompound = question =>
  typeof question==='string' && sensitiveNounTokens(question).some(word=>privateDanishCompound.test(word));
// Use the same normalized token boundaries as retrieval, even after underscore.
// Keep the legacy sentence regex as well for its existing non-token boundaries.
const wageNoun = /^loe?n(?:n(?:en|ene|erne)?|ning(?:en|er|erne)?|niveau(?:et|er|erne)?|udgift(?:en|er|erne)?|forhold(?:et|ene)?|data(?:ene)?|modtager(?:en|e|ne)?|sum(?:men|mer|merne)?)?s?$/u;
const openingHoursNoun = /^a?abningstid(?:en|er|erne)?s?$/u;
export const hasRestrictedDanishWage = question =>
  typeof question==='string' && sensitiveNounTokens(question).some(word=>wageNoun.test(word));
const hasRestrictedOpeningHours = question =>
  typeof question==='string' && sensitiveNounTokens(question).some(word=>openingHoursNoun.test(word));
// Exact bare nouns and the same reviewed credential-topic suffix families.
// This measured-only check prevents underscores from hiding the token start.
const bareSensitiveNoun = /^(?:budget(?:tet|ter|terne)?s?|kodeord(?:et|ene)?s?|password(?:et|ene)?s?|adgangskode(?:n|r|rne)?s?|passwords?(?:polic(?:y|ies)|manager(?:s)?|list(?:s)?|database(?:s)?|hash(?:es)?)|(?:passwords?|adgangskodes?|kodeords?)(?:politik(?:ken|ker|kerne)?|liste(?:n|r|rne)?|database(?:n|r|rne)?|hash(?:en|e|ene)?)s?)$/u;
const hasRestrictedBareNoun = question =>
  typeof question==='string' && sensitiveNounTokens(question).some(word=>bareSensitiveNoun.test(word));
// The caller may use this policy independently before any additional local
// reranking, so sensitive/unsupported/empty/unmeasured queries cannot be
// reinterpreted simply because the primary selector abstained.
export function publicKnowledgeQueryPolicy(question, locale) {
  if(!knowledgeLocales.includes(locale))return {allowed:false,reason:'unmeasured_locale'};
  if(typeof question!=='string')return {allowed:false,reason:'empty'};
  // Invisible characters can split restricted words and bypass intent policy.
  // Reject the whole query rather than silently reinterpret it.
  if(hasInvisiblePublicQueryCharacters(question))return {allowed:false,reason:'out_of_public_scope'};
  if(!tokens(question).length)return {allowed:false,reason:'empty'};
  const normalized=normalize(question);
  if(hasRestrictedDanishCompound(question)||hasRestrictedDanishWage(question)||hasRestrictedOpeningHours(question)||hasRestrictedBareNoun(question)||forbidden.test(normalized)||/\b(?:how many customers|how many employees|hvor mange kunder|hvor mange medarbejdere|exact revenue|turnover|annual revenue|aktuelle lagerbeholdning|current stock)\b/u.test(normalized))return {allowed:false,reason:'out_of_public_scope'};
  if(unsupported.test(normalized))return {allowed:false,reason:'unsupported_topic'};
  return {allowed:true};
}
export function retrievePublicKnowledge(manifest, question, locale) {
  const policy=publicKnowledgeQueryPolicy(question,locale);
  if(!policy.allowed)return {status:policy.reason==='unmeasured_locale'?'unmeasured_locale':'insufficient',entries:[]};
  const words=tokens(question), normalized=normalize(question);
  const all=manifest.entries.filter(e=>e.locale===locale);
  const byId=id=>all.find(e=>e.id===id);
  const result=(ids,status='evidence',note)=>({status,entries:[...new Set(ids)].map(byId).filter(Boolean).slice(0,4),...(note?{note}:{})});
  const products=exactProduct(words);
  // The website names people and their roles, not founders or an incorporation date.
  if(has(words,'founder')||/\b(?:star bag|behind the company|started mr software)\b/u.test(normalized))return result(['company.team'],'partial','founders_not_verified');
  if(has(words,'team'))return result(['company.team']);
  if(has(words,'legal'))return result(['company.legal']);
  if(has(words,'price'))return result(products.length?products.map(p=>p+'.pricing'):['company.pricing'],'partial','price_not_listed');
  if(has(words,'demo'))return result(products.length&&products[0]!=='roady'?[products[0]+'.start','company.contact']:['company.demo','company.contact']);
  if(has(words,'contact'))return result(['company.contact']);
  if(products.length>=2)return result(products.flatMap(p=>[p+'.what',p+'.features']));
  if(products.length===1){
    const id=products[0];
    if(has(words,'start'))return result([id+'.start']);
    if(has(words,'audience')||/\b(?:hvem er|hvem kan|who is|who uses|who can)\b/u.test(normalized))return result([id+'.audience']);
    if(id==='shippy'&&has(words,'tracking'))return result([id+'.tracking',id+'.features']);
    const ranked=all.filter(e=>e.id.startsWith(id+'.')&&!e.id.endsWith('.pricing')).map(e=>({e,...lexical(words,e)})).sort((a,b)=>b.score-a.score||ordinal(a.e.id,b.e.id));
    if(ranked[0]?.hits>=1)return result(ranked.filter(r=>r.score>0).slice(0,2).map(r=>r.e.id));
    if(has(words,'features')||words.every(w=>w===id||stop.has(w)))return result([id+'.what',id+'.features']);
    return result([],'insufficient');
  }
  if(has(words,'example'))return result(['company.workflow-example','company.about'],'partial','case_not_verified');
  if(has(words,'start'))return result(['company.start','company.contact']);
  if(has(words,'products')&&words.every(w=>stop.has(w)||has([w],'products')||has([w],'company')))return result(['company.products']);
  const ranked=all.filter(e=>!e.id.endsWith('.pricing')&&!['company.team','company.legal','company.contact','company.demo'].includes(e.id))
    .map(e=>({e,...lexical(words,e)})).filter(r=>r.hits>=1).sort((a,b)=>b.score-a.score||ordinal(a.e.id,b.e.id));
  if(ranked[0]?.score>=2||ranked[0]?.hits>=1&&matches(words,['varemodtagelse','varemodtagelser','beholdning','beholdninger','inventory','lager','stock','leverance','leverancer','delivery','deliveries','purchase','indkobsordre','indkobsordrer','shipment','shipments','forsendelse','forsendelser','leverandor','leverandorer','supplier','suppliers','afvigelse','afvigelser','discrepancy','discrepancies']))return result(ranked.slice(0,2).map(r=>r.e.id));
  if(has(words,'company')&&words.every(w=>stop.has(w)||has([w],'company')))return result(['company.about','company.products']);
  return result([],'insufficient');
}
