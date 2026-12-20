// A read-only MCP server (Streamable HTTP) for the products and contact details on the front page.
// It is stateless: no sessions, nothing stored. The tools return what the WebMCP tools in js/agent-tools.js read
// from the page, built from the same homepage content.
//
// Protocol versions: 2026-07-28 carries its version in every request (no initialize handshake);
// 2025-03-26 to 2025-11-25 start with initialize. Both are answered with plain JSON, never a stream.
// Any Origin is accepted: the server is public, read-only and takes no credentials, so a DNS rebinding page
// could read nothing it could not read itself.

export const mcpVersions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const modern = '2026-07-28';
const legacy = mcpVersions.filter(version => version !== modern);
const metaVersion = 'io.modelcontextprotocol/protocolVersion';
const headerMismatch = -32020;
const unsupportedVersion = -32022;
const maxBody = 64 * 1024;

export const mcpServerInfo = {
  name: 'mr-software', title: 'MR Software', version: '1.0.0',
  description: 'Read-only MR Software products and contact details, in English and Danish.',
  websiteUrl: 'https://mrsoftware.dk/',
};
// The MCP Server Card (SEP-2127) and the AI Catalog that lists it, written into the public bundle.
// Only tools/azure-public-origin.mjs serves them: /mcp/server-card and /.well-known/ai-catalog.json.
const site = 'https://mrsoftware.dk';
export const mcpDiscoveryFiles = new Map([
  ['.agent/mcp-server-card.json', {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'dk.mrsoftware/website', version: mcpServerInfo.version, title: mcpServerInfo.title,
    description: mcpServerInfo.description, websiteUrl: site + '/',
    remotes: [{ type: 'streamable-http', url: site + '/mcp', supportedProtocolVersions: mcpVersions }],
  }],
  ['.well-known/ai-catalog.json', {
    specVersion: '0.9',
    host: { displayName: 'MR Software' },
    entries: [{
      identifier: 'urn:air:mrsoftware.dk:website:mcp', displayName: 'MR Software products and contact',
      type: 'application/mcp-server-card+json', url: site + '/mcp/server-card',
      representativeQueries: ['What products does MR Software make?', 'How do I contact MR Software?', 'How do I book a Roady demo?'],
    }],
  }],
].map(([file, value]) => [file, JSON.stringify(value, null, 2) + '\n']));
const instructions = 'Read-only facts from mrsoftware.dk: the four products and how to contact MR Software. '
  + 'Give the person the links and the contact address. Nothing can be booked or sent through this server.';
const capabilities = { tools: { listChanged: false } };
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name',
  'Access-Control-Max-Age': '86400',
};
const language = { type: 'string', enum: ['en', 'da'], description: 'The page language: en (the default) or da.' };
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function mcpTools(productIds) {
  return [
    {
      name: 'list_products', title: 'List products', annotations,
      description: 'Lists the MR Software products on mrsoftware.dk, with a one-line summary and a link to each.',
      inputSchema: { type: 'object', properties: { language }, additionalProperties: false },
    },
    {
      name: 'get_product', title: 'Get a product', annotations,
      description: 'Gets one MR Software product from mrsoftware.dk: its name, summary and link.',
      inputSchema: {
        type: 'object', required: ['id'], additionalProperties: false,
        properties: { id: { type: 'string', enum: productIds, description: 'The product, such as ' + productIds[0] + '.' }, language },
      },
    },
    {
      name: 'get_contact', title: 'Get contact details', annotations,
      description: 'Gets how to contact MR Software, book a demo and ask for a price, as mrsoftware.dk says it.',
      inputSchema: { type: 'object', properties: { language }, additionalProperties: false },
    },
  ];
}

// The tool answers, the same shapes as the WebMCP tools: { language, products }, { language, ...product } and
// { language, email, contact, demo, demoLink, pricing }. An argument the schema does not allow is a tool error.
function runTool(name, args, productIds) {
  if (args === undefined) args = {};
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { error: 'The arguments must be an object.' };
  const allowed = name === 'get_product' ? ['id', 'language'] : ['language'];
  const extra = Object.keys(args).find(key => !allowed.includes(key));
  if (extra) return { error: `Unknown argument: ${extra}.` };
  if (args.language !== undefined && !['en', 'da'].includes(args.language)) return { error: 'The language must be en or da.' };
  const locale = args.language ?? 'en';
  return { locale, run: page => {
    if (name === 'list_products') return { language: locale, products: page.products };
    if (name === 'get_contact') return { language: locale, ...page.contact };
    if (!productIds.includes(args.id)) return null;
    const product = page.products.find(item => item.id === args.id);
    return product ? { language: locale, ...product } : null;
  } };
}

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', ...cors, ...extra },
});
const failure = (id, code, message, status, data) => json({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } }, status);

// Mcp-Name may carry a value as =?base64?…?=; it is compared decoded.
function headerName(value) {
  const encoded = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value ?? '');
  return encoded ? Buffer.from(encoded[1], 'base64').toString('utf8') : value;
}

// read(locale) gives { products, contact } for one page language; productIds are the products the tools accept.
export function createMcpHandler({ read, productIds }) {
  const tools = mcpTools(productIds);
  return async function mcp({ method, headers, body }) {
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST, OPTIONS', ...cors } });
    if (!/^application\/json(?:\s*;|$)/i.test(headers['content-type'] ?? '')) return failure(null, -32600, 'Send JSON as application/json.', 415);
    if (body.length > maxBody) return failure(null, -32600, 'The request is too large.', 413);
    let message;
    try { message = JSON.parse(body.toString('utf8')); } catch { return failure(null, -32700, 'Parse error', 400); }
    if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0'
      || typeof message.method !== 'string' || (message.params !== undefined && (typeof message.params !== 'object' || message.params === null || Array.isArray(message.params)))) {
      return failure(message?.id ?? null, -32600, 'Invalid request', 400);
    }
    // A notification needs no answer.
    if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202, headers: cors });
    const { id, method: rpc, params = {} } = message;
    if (!['string', 'number'].includes(typeof id)) return failure(null, -32600, 'Invalid request id', 400);

    const header = headers['mcp-protocol-version'];
    const requested = params._meta?.[metaVersion];
    let version;
    if (requested !== undefined || header === modern) {
      // 2026-07-28 and later: the version is in _meta, and the headers mirror the body.
      if (requested === undefined || header !== requested) return failure(id, headerMismatch, 'MCP-Protocol-Version must match _meta.' + metaVersion + '.', 400);
      if (requested !== modern) return failure(id, unsupportedVersion, 'Unsupported protocol version', 400, { supported: mcpVersions, requested });
      if (headers['mcp-method'] !== rpc) return failure(id, headerMismatch, 'Mcp-Method must match the request method.', 400);
      if (rpc === 'tools/call' && headerName(headers['mcp-name']) !== params.name) return failure(id, headerMismatch, 'Mcp-Name must match the tool name.', 400);
      version = modern;
    } else if (rpc === 'initialize') {
      version = legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0];
    } else {
      // Before 2025-06-18 there was no header; such a request is read as 2025-03-26.
      version = header ?? '2025-03-26';
      if (!legacy.includes(version)) return failure(id, unsupportedVersion, 'Unsupported protocol version', 400, { supported: mcpVersions, requested: version });
    }
    const done = version === modern ? { resultType: 'complete' } : {};
    const cacheable = version === modern ? { ...done, ttlMs: 3_600_000, cacheScope: 'public' } : {};
    const result = value => json({ jsonrpc: '2.0', id, result: value });

    if (rpc === 'initialize' && version !== modern) {
      return result({ protocolVersion: version, capabilities, serverInfo: mcpServerInfo, instructions });
    }
    if (rpc === 'server/discover') {
      return result({ supportedVersions: mcpVersions, capabilities, instructions, ...cacheable,
        _meta: { 'io.modelcontextprotocol/serverInfo': mcpServerInfo } });
    }
    if (rpc === 'ping' && version !== modern) return result({});
    if (rpc === 'tools/list') return result({ tools, ...cacheable });
    if (rpc === 'tools/call') {
      if (!tools.some(tool => tool.name === params.name)) return failure(id, -32602, 'Unknown tool: ' + String(params.name), 200);
      const call = runTool(params.name, params.arguments, productIds);
      if (call.error) return result({ content: [{ type: 'text', text: call.error }], isError: true, ...done });
      const value = call.run(await read(call.locale));
      if (!value) return result({ content: [{ type: 'text', text: 'That product is not on the page.' }], isError: true, ...done });
      return result({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value, isError: false, ...done });
    }
    return failure(id, -32601, 'Method not found', version === modern ? 404 : 200);
  };
}
