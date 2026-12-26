// A small A2A agent (A2A 1.0, JSON-RPC binding) that answers with the products and contact details on the
// front page. It is read-only and keeps nothing: it reads a message only to pick the language and whether the
// person asks about contact, a demo or a price, and answers at once with a message, never a task.
import { randomUUID } from 'node:crypto';
import { isPublicLocale } from './azure-locales.mjs';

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
  description: 'Answers with MR Software\'s products and how to contact the company, from mrsoftware.dk. Read-only.',
  version: '1.0.0',
  provider: { organization: 'MR software I/S', url: site + '/' },
  documentationUrl: site + '/.well-known/agent-skills/mr-software/SKILL.md',
  supportedInterfaces: [{ url: site + '/a2a', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
  capabilities: { streaming: false, pushNotifications: false, extendedAgentCard: false },
  defaultInputModes: ['text/plain'],
  defaultOutputModes: ['text/plain', 'application/json'],
  skills: [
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
function answer(text, page, locale) {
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
export function createA2aHandler({ read }) {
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
      const text = sent.parts.map(part => typeof part.text === 'string' ? part.text : '').join('\n').slice(0, 4000);
      const locale = detectLocale(params.metadata?.language, text);
      const reply = answer(text, await read(locale), locale);
      return json({ jsonrpc: '2.0', id, result: { message: {
        messageId: randomUUID(), contextId: typeof sent.contextId === 'string' && sent.contextId ? sent.contextId : randomUUID(),
        role: 'ROLE_AGENT',
        parts: [{ text: reply.text, mediaType: 'text/plain' }, { data: reply.data, mediaType: 'application/json' }],
        metadata: { skill: reply.skill },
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
