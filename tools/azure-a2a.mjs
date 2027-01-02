// A read-only A2A agent with deterministic extractive retrieval over the public
// knowledge corpus. It cites the published pages; it never invents or generates facts,
// executes a task, or retains the person's question.
import { randomUUID } from 'node:crypto';
import { isPublicLocale, localeHome } from './azure-locales.mjs';
import { publicKnowledgePath } from './azure-public-knowledge.mjs';
import { retrievePublicKnowledge, knowledgeLocales, hasInvisiblePublicQueryCharacters, hasRestrictedDanishCompound, publicKnowledgeQueryPolicy } from './azure-public-knowledge-query.mjs';

const site = 'https://mrsoftware.dk';
const maxBody = 64 * 1024;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, A2A-Version, A2A-Extensions',
  'Access-Control-Max-Age': '86400',
};

export const a2aAgentCard = {
  name: 'MR Software',
  description: 'Retrieves and cites public company and product knowledge from mrsoftware.dk. Read-only, no generated answers.',
  version: '1.0.0',
  provider: { organization: 'MR software I/S', url: site + '/' },
  documentationUrl: site + '/.well-known/agent-skills/mr-software/SKILL.md',
  supportedInterfaces: [{ url: site + '/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
  capabilities: { streaming: false, pushNotifications: false, extendedAgentCard: false },
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['text/plain', 'application/json'],
  skills: [
    {id:'public-knowledge',name:'Public company knowledge',tags:['company','team','product details','sources'],
      description:'Returns cited Danish/English public knowledge excerpts or an explicit insufficient-evidence result.',
      examples:['Who is on the MR Software team?','Hvordan adskiller Roady sig fra Shippy?']},
    {
      id: 'products', name: 'Products', tags: ['products', 'software'],
      description: 'Lists the four MR Software products with a one-line summary and a link to each, in the site languages.',
      examples: ['What does MR Software make?', 'Hvilke produkter har MR Software?'],
    },
    {
      id: 'contact', name: 'Contact', tags: ['contact', 'demo', 'pricing'],
      description: 'Says how to contact MR Software, book a Roady demo and ask for a price, in the site languages.',
      examples: ['How do I book a Roady demo?', 'Hvordan kontakter jeg MR Software?'],
    },
  ],
};
// Written into the public bundle; tools/azure-public-origin.mjs serves it at /.well-known/agent-card.json.
export const a2aDiscoveryFiles = new Map([['.well-known/agent-card.json', JSON.stringify(a2aAgentCard, null, 2) + '\n']]);
export const a2aCatalogEntry = {
  identifier: 'urn:air:mrsoftware.dk:website:a2a', displayName: 'MR Software agent',
  type: 'application/a2a-agent-card+json', url: site + '/.well-known/agent-card.json',
  representativeQueries: ['What does MR Software make?', 'How do I contact MR Software?'],
};

const danish = /[æøå]|\b(?:hvad|hvem|hvordan|hvor|hvilke|hvornår|kontakt|kontakte|pris|priser|produkter|jeres|jer|ikke|skal|gerne|tak)\b/i;
const contactTopic = /\b(?:whatsapp|contact|kontakt\w*|demo\w*|price\w*|pricing|pris\w*|preis\w*|prijs\w*|hinta\w*|cost\w*|koste\w*|quote|tilbud|offert\w*|tarjous|yhteys\w*|e-?mail|mail|book\w*|boka\w*|varaa\w*|reach|call|ring\w*)\b/i;
const words = {
  en: { products: 'MR Software makes four products:', contact: 'Contact', email: 'Email', demo: 'Book a Roady demo', subject: 'with the subject', pricing: 'Pricing' },
  da: { products: 'MR Software laver fire produkter:', contact: 'Kontakt', email: 'E-mail', demo: 'Book en Roady-demo', subject: 'med emnet', pricing: 'Priser' },
  sv: { products: 'MR Software gör fyra produkter:', contact: 'Kontakt', email: 'E-post', demo: 'Boka en Roady-demo', subject: 'med ämnet', pricing: 'Priser' },
  nb: { products: 'MR Software lager fire produkter:', contact: 'Kontakt', email: 'E-post', demo: 'Book en Roady-demo', subject: 'med emnet', pricing: 'Priser' },
  de: { products: 'MR Software macht vier Produkte:', contact: 'Kontakt', email: 'E-Mail', demo: 'Eine Roady-Demo buchen', subject: 'mit dem Betreff', pricing: 'Preise' },
  fi: { products: 'MR Software tekee neljä tuotetta:', contact: 'Yhteystiedot', email: 'Sähköposti', demo: 'Varaa Roady-demo', subject: 'aiheella', pricing: 'Hinnoittelu' },
  nl: { products: 'MR Software maakt vier producten:', contact: 'Contact', email: 'E-mail', demo: 'Boek een Roady-demo', subject: 'met het onderwerp', pricing: 'Prijzen' },
};
// JavaScript \b treats ä and ö as non-letters, so these checks use Unicode letter edges.
const word = (...items) => new RegExp('(?:^|[^\\p{L}])(?:' + items.join('|') + ')(?:$|[^\\p{L}])', 'iu');
const finnish = word('mitä', 'miten', 'mikä', 'tuotteet', 'tuotteita', 'yhteystiedot', 'hinta', 'hinnat', 'tekee');
const dutch = word('welke', 'hoe', 'producten', 'prijs', 'prijzen', 'offerte');
const german = /ß/i;
const germanWords = word('welche', 'wie', 'produkte', 'preis', 'preise', 'angebot', 'können', 'und', 'ich', 'sie');
const swedish = word('vilka', 'hur', 'vad', 'och', 'göra', 'gör');
const norwegian = word('hva', 'dere', 'bokmål', 'norsk');
function detectLocale(asked, text) {
  if (isPublicLocale(asked)) return asked;
  if (finnish.test(text)) return 'fi';
  if (dutch.test(text)) return 'nl';
  if (german.test(text) || germanWords.test(text)) return 'de';
  if (swedish.test(text)) return 'sv';
  if (norwegian.test(text)) return 'nb';
  return danish.test(text) ? 'da' : 'en';
}

// The answer: the same data as the MCP and WebMCP tools, and a short text version of it.
function legacyAnswer(text, page, locale) {
  const w = words[locale];
  if (contactTopic.test(text)) {
    const subject = decodeURIComponent(page.contact.demoLink.split('subject=')[1] ?? '');
    return {
      skill: 'contact', data: { language: locale, ...page.contact },
      text: [page.contact.contact, `${w.email}: ${page.contact.email}`,
        ...(page.contact.whatsapp ? [`WhatsApp: ${page.contact.whatsapp}`] : []),
        `${w.demo}: ${page.contact.demo} ${page.contact.email}, ${w.subject} "${subject}".`, `${w.pricing}: ${page.contact.pricing}`].join('\n'),
    };
  }
  return {
    skill: 'products', data: { language: locale, products: page.products },
    text: [w.products, ...page.products.map(product => `- ${product.name}: ${product.summary} ${product.url}`),
      `${w.contact}: ${page.contact.email}`].join('\n'),
  };
}

const listingTopic = /(?:\b(?:products?|produkter|produkten|produits|tuotteet|tuotteita|make|lager|laver|g\u00f6r|tekee)\b)/iu;
const notice = {
  da: {evidence:'Her er de relevante uddrag fra det offentlige websted.',insufficient:'Jeg kan ikke bekræfte et svar ud fra MR Softwares offentlige viden. Spørg os direkte, hvis du vil vide mere.',
    notMeasured:'Denne viden er endnu ikke målt på det valgte sprog. Dansk og engelsk er tilgængelige.',
    founders_not_verified:'Webstedet beskriver holdet og deres roller, men bekræfter ikke, hvem der stiftede virksomheden.',
    case_not_verified:'Webstedet beskriver dette eksempel; det er ikke i sig selv dokumentation for en navngiven kundecase eller et målt resultat.',
    price_not_listed:'Jeg kan kun henvise til den aktuelt publicerede pristekst, ikke beregne eller bekræfte et tilbud.'},
  en: {evidence:'Here are the relevant excerpts from the public website.',insufficient:'I cannot confirm an answer from MR Software’s public knowledge. Please contact the company for more information.',
    notMeasured:'Knowledge coverage is not yet measured in the requested language. Danish and English are available.',
    founders_not_verified:'The website names the team and their roles, but does not confirm who founded the company.',
    case_not_verified:'The website describes this example; it is not itself proof of a named customer case or a measured outcome.',
    price_not_listed:'I can only cite the currently published pricing text, not calculate or confirm a quote.'},
};
function groundedAnswer(text, page, locale, manifest) {
  if (!manifest || !knowledgeLocales.includes(locale)) {
    // Existing public catalogue really is available in all seven site languages,
    // but no unmeasured knowledge answer may masquerade as a measured locale.
    if (contactTopic.test(text) || listingTopic.test(text)) return {...legacyAnswer(text,page,locale),knowledge:{status:'unmeasured_locale',revision:manifest?.revision,sources:[]}};
    return {skill:'public-knowledge',text:notice.en.notMeasured,data:{language:locale,status:'unmeasured_locale',sources:[],availableLanguages:knowledgeLocales}};
  }
  const found=retrievePublicKnowledge(manifest,text,locale), messages=notice[locale];
  const sources=found.entries.map(({id,title,sourceUrl,contentSha256})=>({id,title,sourceUrl,contentSha256}));
  const knowledge={status:found.status,revision:manifest.revision,sources};
  // Preserve the established contact and product-list structured payloads; include
  // source references in A2A metadata. Detailed questions get actual excerpts.
  const ids=found.entries.map(e=>e.id);
  if (found.status==='evidence' && ids.length===1 && ids[0]==='company.products')
    return {...legacyAnswer('products',page,locale),knowledge};
  if (ids.length && ids.every(id=>['company.contact','company.demo','company.pricing'].includes(id))) {
    const legacy=legacyAnswer('contact',page,locale);
    const references=found.entries.map(e=>e.sourceUrl).filter((url,i,urls)=>urls.indexOf(url)===i).join('\n');
    return {...legacy,text:[...(found.note?[messages[found.note]]:[]),legacy.text,references].join('\n'),knowledge};
  }
  const intro=found.note?messages[found.note]:found.status==='insufficient'?messages.insufficient:messages.evidence;
  const excerpt=found.entries.map((e,i)=>`[${i+1}] ${e.title}\n${e.text}\n${e.sourceUrl}`);
  if (ids.length&&ids.every(id=>id.endsWith('.pricing'))) {
    const legacy=legacyAnswer('contact',page,locale);
    return {...legacy,text:[intro,...excerpt].join('\n\n'),knowledge};
  }
  return {skill:'public-knowledge',text:[intro,...excerpt].join('\n\n'),data:{language:locale,...knowledge,entries:found.entries.map(e=>({id:e.id,title:e.title,text:e.text,sourceUrl:e.sourceUrl,contentSha256:e.contentSha256}))},knowledge};
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });
const errors = {
  taskNotFound: [-32001, 'Task not found', 'TASK_NOT_FOUND'],
  pushNotSupported: [-32003, 'Push notifications are not supported', 'PUSH_NOTIFICATION_NOT_SUPPORTED'],
  unsupported: [-32004, 'This operation is not supported', 'UNSUPPORTED_OPERATION'],
  contentType: [-32005, 'Only text and JSON data parts are supported', 'CONTENT_TYPE_NOT_SUPPORTED'],
  noExtendedCard: [-32007, 'There is no extended Agent Card', 'EXTENDED_AGENT_CARD_NOT_CONFIGURED'],
  version: [-32009, 'This agent speaks A2A 1.0', 'VERSION_NOT_SUPPORTED'],
};
function failure(id, [code, message, reason], status = 200) {
  const data = reason ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'a2a-protocol.org' }] : undefined;
  return json({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } }, status);
}
const invalid = (id, message) => failure(id, [-32602, message]);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// read(locale) gives { products, contact } for one page language, like the MCP server.
export function createA2aHandler({ read, readKnowledge }) {
  return async function a2a({ method, headers, url, body }) {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST, OPTIONS', ...cors } });
    if (!/^application\/(?:a2a\+)?json(?:\s*;|$)/i.test(headers['content-type'] ?? '')) return failure(null, [-32600, 'Send JSON as application/json.'], 415);
    if (body.length > maxBody) return failure(null, [-32600, 'The request is too large.'], 413);
    let message;
    try { message = JSON.parse(body.toString('utf8')); } catch { return failure(null, [-32700, 'Invalid JSON payload'], 400); }
    if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string'
      || !['string', 'number'].includes(typeof message.id) || (message.params !== undefined && !isObject(message.params))) {
      return failure(isObject(message) && ['string', 'number'].includes(typeof message.id) ? message.id : null, [-32600, 'Request payload validation error'], 400);
    }
    const { id, method: rpc, params = {} } = message;
    // An empty version means 0.3, which this agent does not speak.
    const version = headers['a2a-version'] ?? url.searchParams.get('A2A-Version') ?? '';
    if (!/^1\.0(?:\.\d+)?$/.test(version.trim())) return failure(id, errors.version);

    if (rpc === 'SendMessage') {
      const sent = params.message;
      if (!isObject(sent) || typeof sent.messageId !== 'string' || !sent.messageId || sent.role !== 'ROLE_USER'
        || !Array.isArray(sent.parts) || !sent.parts.length || !sent.parts.every(isObject)) {
        return invalid(id, 'The message needs a messageId, the role ROLE_USER and at least one part.');
      }
      // An empty taskId is the same as none: ProtoJSON clients may send default values.
      if (sent.taskId) return failure(id, errors.taskNotFound);
      if (params.configuration?.taskPushNotificationConfig) return failure(id, errors.pushNotSupported);
      if (sent.parts.some(part => part.raw !== undefined || part.url !== undefined)) return failure(id, errors.contentType);
      const rawText = sent.parts.map(part => typeof part.text === 'string' ? part.text : '').join('\n');
      const text = rawText.slice(0, 4000);
      const locale = detectLocale(params.metadata?.language, text);
      let reply;
      // Check the whole bounded request before clipping or reading a snapshot.
      // Keep the existing raw cross-locale refusal before the legacy unmeasured
      // catalogue fallback; run the full public policy for measured languages.
      const measured=knowledgeLocales.includes(locale);
      if(hasInvisiblePublicQueryCharacters(rawText)||hasRestrictedDanishCompound(rawText)||
          measured&&!publicKnowledgeQueryPolicy(rawText,locale).allowed){
        const knowledge={status:measured?'insufficient':'unmeasured_locale',sources:[]};
        reply={skill:'public-knowledge',text:measured?notice[locale].insufficient:notice.en.notMeasured,
          data:{language:locale,...knowledge,entries:[]},knowledge};
      }else{
        const knowledge = readKnowledge ? await readKnowledge(locale) : null;
        reply = groundedAnswer(text, knowledge?.page ?? await read(locale), locale, knowledge?.manifest);
      }
      return json({ jsonrpc: '2.0', id, result: { message: {
        messageId: randomUUID(), contextId: typeof sent.contextId === 'string' && sent.contextId ? sent.contextId : randomUUID(),
        role: 'ROLE_AGENT',
        parts: [{ text: reply.text, mediaType: 'text/plain' }, { data: reply.data, mediaType: 'application/json' }],
        metadata: { skill: reply.skill, ...(reply.knowledge?{knowledge:reply.knowledge,corpus:site+publicKnowledgePath}:{}) },
      } } });
    }
    // The agent answers at once and keeps no tasks.
    if (['GetTask', 'CancelTask', 'SubscribeToTask'].includes(rpc)) return failure(id, errors.taskNotFound);
    if (rpc === 'ListTasks') return json({ jsonrpc: '2.0', id, result: { tasks: [], nextPageToken: '', pageSize: 0, totalSize: 0 } });
    if (rpc === 'SendStreamingMessage') return failure(id, errors.unsupported);
    if (/^(?:Create|Get|List|Delete)TaskPushNotificationConfigs?$/.test(rpc)) return failure(id, errors.pushNotSupported);
    if (rpc === 'GetExtendedAgentCard') return failure(id, errors.noExtendedCard);
    return failure(id, [-32601, 'Method not found']);
  };
}
