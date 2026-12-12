import schema from '../vendor/boney/cms-v1/schema.json' with { type: 'json' };
import { CmsError } from '../vendor/boney/cms-v1/worker.js';
import { object, operations } from './editorial-operations.mjs';
import { editorialTargetLocales } from './editorial-locale-drafts.mjs';

export const editorialMcpPath = '/mcp/cms';
export const editorialMcpMetadataPath = '/.well-known/oauth-protected-resource' + editorialMcpPath;
export const editorialMcpClientSetting = 'CMS_MCP_AUTHY_CLIENT_ID';

export function editorialMcpClientId(env) {
  const id = env[editorialMcpClientSetting];
  const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (typeof id !== 'string' || !guid.test(id) || /^0+(?:-0+)+$/.test(id)) return null;
  if ([env.AUTHY_CLIENT_ID, env.PLATFORM_CMS_AUTHY_CLIENT_ID].some(value => value?.trim().toLowerCase() === id)) return null;
  return id;
}

const supportedVersions = ['2025-11-25', '2025-06-18'];
const prefix = 'cms_v1_';
// Some MCP clients close each branch of the wire schema's locale presence check,
// preventing da and en from being sent together. The CMS validates locale presence.
const draftContent = {
  type: 'object',
  description: 'Localized content for the new revision. Include both locales to keep a complete translation.',
  additionalProperties: false,
  minProperties: 1,
  properties: schema.$defs.content.properties,
};
const jobId = { type: 'string', format: 'uuid' };
const tools = Array.from(operations, ([operation, { permission, schema: definition, description, readOnly, queue }]) => {
  const write = permission !== 'read' && !readOnly;
  const base = !definition ? { type: 'object', additionalProperties: false, required: ['jobId'], properties: { jobId } }
    : queue ? { ...schema.$defs[definition], required: [...schema.$defs[definition].required, 'jobId'], properties: { ...schema.$defs[definition].properties, jobId } } : schema.$defs[definition];
  return {
    name: prefix + operation,
    description: write ? `${description} Show the preview to the person and wait for their explicit confirmation before using the token.` : description,
    inputSchema: {
      ...base, $defs: schema.$defs,
      ...(write && {
        required: base.required.filter(key => key !== 'idempotencyKey'),
        properties: {
          ...base.properties,
          ...(operation === 'draft' && {
            content: draftContent,
            translationLocales: { type: 'array', uniqueItems: true, items: { enum: editorialTargetLocales.map(item => item.locale) } },
          }),
          confirmationToken: { type: 'string', maxLength: 80 },
        },
      }),
    },
    annotations: { readOnlyHint: !write, destructiveHint: write, idempotentHint: operation !== 'translation-collect', openWorldHint: false },
  };
});

export async function handleEditorialMcp(message, call, protocolVersion, respond, { canTranslate, canQueue } = {}) {
  const error = (code, message, id = null, status = 200) => respond({ jsonrpc: '2.0', id, error: { code, message } }, status);
  if (protocolVersion !== null && !supportedVersions.includes(protocolVersion)) {
    return error(-32600, 'Unsupported MCP protocol version', null, 400);
  }
  if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return error(-32600, 'Invalid Request', null, 400);
  }
  if (!Object.hasOwn(message, 'id') && message.method.startsWith('notifications/')) return respond(null, 202);
  const { id, method, params } = message;
  if (typeof id !== 'string' && !Number.isSafeInteger(id)) return error(-32600, 'Invalid Request', null, 400);
  const success = result => respond({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') {
    if (typeof params?.protocolVersion !== 'string') return error(-32602, 'Invalid params', id);
    return success({
      protocolVersion: supportedVersions.includes(params.protocolVersion) ? params.protocolVersion : supportedVersions[0],
      capabilities: { tools: {} }, serverInfo: { name: 'mrsoftware-editorial-cms', version: '1.0.0' },
    });
  }
  if (method === 'ping') return success({});
  if (method === 'tools/list') return success({ tools: tools.filter(tool => (canTranslate || tool.name !== prefix + 'translate') && (canQueue || !tool.name.startsWith(prefix + 'translation-'))) });
  if (method !== 'tools/call') return error(-32601, 'Method not found', id);
  if (typeof params?.name !== 'string' || !params.name.startsWith(prefix) || !object(params.arguments)) {
    return error(-32602, 'Invalid params', id);
  }
  try {
    const result = await call('mcp', params.name.slice(prefix.length), params.arguments);
    return success({ content: [{ type: 'text', text: JSON.stringify(result) }] });
  } catch (exception) {
    if (!(exception instanceof CmsError)) throw exception;
    const result = { error: { code: exception.code } };
    return success({ isError: true, content: [{ type: 'text', text: JSON.stringify(result) }] });
  }
}
