// Read-only tools that a page offers to an AI agent in the visitor's own browser (WebMCP).
// No network calls, storage or sign-in of its own: a tool reads what the host gives it.
// Without browser support nothing is registered and nothing changes on the page.
const NAME = /^[a-z][a-z0-9_]{0,63}$/;
const PROPERTY_TYPES = new Set(['string', 'integer', 'number', 'boolean']);
const PROPERTY_KEYS = new Set(['type', 'description', 'enum', 'maxLength', 'minimum', 'maximum']);
const SCHEMA_KEYS = new Set(['type', 'properties', 'required', 'additionalProperties']);
const TOOL_KEYS = new Set(['name', 'description', 'kind', 'inputSchema', 'run', 'untrustedContent']);

/** A failure a tool reports to the agent, as `{ error: { code, message } }`, the same shape as Boney.Mcp. */
export class WebMcpToolError extends Error {
  constructor(code, message) {
    super(message);
    if (typeof code !== 'string' || !NAME.test(code)) throw new TypeError('A tool error code is a lower-case snake_case word.');
    this.name = 'WebMcpToolError';
    this.code = code;
  }
}

const fail = message => { throw new TypeError('WebMCP: ' + message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const failure = (code, message) => ({ error: { code, message } });

/**
 * The browser's model context for a document, or null when the browser has none.
 * Current Chrome exposes document.modelContext; builds before Chromium 150 exposed navigator.modelContext.
 */
export function modelContext(root = globalThis.document) {
  const usable = context => (context && typeof context.registerTool === 'function' ? context : null);
  return usable(root?.modelContext) ?? usable(root?.defaultView?.navigator?.modelContext)
    ?? (root === globalThis.document ? usable(globalThis.navigator?.modelContext) : null);
}

function checkProperty(name, property, path) {
  if (!plain(property)) fail(path + ' must be an object.');
  for (const key of Object.keys(property)) if (!PROPERTY_KEYS.has(key)) fail(`${path} has an unsupported keyword: ${key}.`);
  if (!PROPERTY_TYPES.has(property.type)) fail(`${path} must be a string, integer, number or boolean.`);
  if (property.description !== undefined && typeof property.description !== 'string') fail(path + '.description must be text.');
  if (property.enum !== undefined && (!Array.isArray(property.enum) || !property.enum.length
      || property.enum.some(value => !matchesType(property.type, value)))) fail(`${path}.enum must list values of type ${property.type}.`);
  if (property.maxLength !== undefined && (property.type !== 'string' || !Number.isInteger(property.maxLength) || property.maxLength < 1))
    fail(path + '.maxLength must be a positive integer on a string.');
  for (const bound of ['minimum', 'maximum'])
    if (property[bound] !== undefined && (!['integer', 'number'].includes(property.type) || !Number.isFinite(property[bound])))
      fail(`${path}.${bound} must be a finite number on a number.`);
  if (!NAME.test(name)) fail(`${path}: argument names are lower-case snake_case.`);
}

// Each schema is closed, as in Boney.Mcp: flat arguments of four plain types, no unknown keys.
function checkSchema(schema, tool) {
  const path = tool + '.inputSchema';
  if (!plain(schema)) fail(path + ' must be an object.');
  for (const key of Object.keys(schema)) if (!SCHEMA_KEYS.has(key)) fail(`${path} has an unsupported keyword: ${key}.`);
  if (schema.type !== 'object') fail(path + '.type must be "object".');
  if (schema.additionalProperties !== false) fail(path + '.additionalProperties must be false.');
  if (!plain(schema.properties)) fail(path + '.properties must be an object.');
  for (const [name, property] of Object.entries(schema.properties)) checkProperty(name, property, `${path}.properties.${name}`);
  const required = schema.required ?? [];
  if (!Array.isArray(required) || new Set(required).size !== required.length
      || required.some(name => !Object.hasOwn(schema.properties, name))) fail(path + '.required must name listed properties once.');
}

function matchesType(type, value) {
  if (type === 'string') return typeof value === 'string';
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'integer') return Number.isSafeInteger(value);
  return typeof value === 'number' && Number.isFinite(value);
}

// The browser does not check arguments against the schema, so every call is checked here.
function readArguments(schema, input) {
  let given = input ?? {};
  // Some agents send the arguments as JSON text rather than an object.
  if (typeof given === 'string') {
    try { given = JSON.parse(given); } catch { return { error: failure('invalid_arguments', 'Arguments must be an object.') }; }
  }
  if (!plain(given)) return { error: failure('invalid_arguments', 'Arguments must be an object.') };
  const value = {};
  for (const [name, argument] of Object.entries(given)) {
    const property = schema.properties[name];
    if (!property) return { error: failure('invalid_arguments', `Unknown argument: ${name}.`) };
    if (argument === undefined) continue;
    if (!matchesType(property.type, argument)) return { error: failure('invalid_arguments', `${name} must be of type ${property.type}.`) };
    if (property.enum && !property.enum.includes(argument)) return { error: failure('invalid_arguments', `${name} must be one of: ${property.enum.join(', ')}.`) };
    // JSON Schema counts characters (code points), not UTF-16 units, so one emoji is one character.
    if (property.maxLength !== undefined && [...argument].length > property.maxLength) return { error: failure('invalid_arguments', `${name} is longer than ${property.maxLength} characters.`) };
    if (property.minimum !== undefined && argument < property.minimum) return { error: failure('invalid_arguments', `${name} is below ${property.minimum}.`) };
    if (property.maximum !== undefined && argument > property.maximum) return { error: failure('invalid_arguments', `${name} is above ${property.maximum}.`) };
    value[name] = argument;
  }
  for (const name of schema.required ?? []) if (!Object.hasOwn(value, name)) return { error: failure('invalid_arguments', `${name} is required.`) };
  return { value };
}

function checkTool(tool, names) {
  if (!plain(tool)) fail('every tool must be an object.');
  for (const key of Object.keys(tool)) if (!TOOL_KEYS.has(key)) fail(`${tool.name ?? 'a tool'} has an unsupported field: ${key}.`);
  if (typeof tool.name !== 'string' || !NAME.test(tool.name)) fail(`tool names are lower-case snake_case, at most 64 characters: ${tool.name}.`);
  if (names.has(tool.name)) fail('two tools are named ' + tool.name + '.');
  names.add(tool.name);
  if (typeof tool.description !== 'string' || !tool.description.trim()) fail(tool.name + ' needs a description.');
  if (tool.kind === 'write') fail(tool.name + ' changes something. Version 0.1 registers read tools only; writes need the confirmation of Boney.Mcp.');
  if (tool.kind !== 'read') fail(tool.name + ' must say kind: "read".');
  checkSchema(tool.inputSchema, tool.name);
  if (typeof tool.run !== 'function') fail(tool.name + ' needs a run function.');
  if (tool.untrustedContent !== undefined && typeof tool.untrustedContent !== 'boolean') fail(tool.name + '.untrustedContent must be true or false.');
}

function browserTool(tool, onError) {
  const inputSchema = structuredClone(tool.inputSchema);
  return {
    name: tool.name,
    description: tool.description,
    inputSchema,
    annotations: { readOnlyHint: true, untrustedContentHint: tool.untrustedContent === true },
    async execute(input, options = {}) {
      const signal = options?.signal;
      const read = readArguments(inputSchema, input);
      if (read.error) return read.error;
      try {
        const result = await tool.run(read.value, { signal });
        // The browser hands the result to the agent as JSON, so only JSON leaves the tool.
        return result === undefined ? null : JSON.parse(JSON.stringify(result));
      } catch (error) {
        if (signal?.aborted) throw error;
        if (error instanceof WebMcpToolError) return failure(error.code, error.message);
        onError(error, tool.name);
        return failure('tool_failed', 'The tool failed.');
      }
    },
  };
}

/**
 * Offers read-only tools to an agent in the visitor's browser.
 * Throws for a tool definition that breaks the contract, so a mistake shows up in the host's tests.
 * Returns `ready`, the names the browser accepted (empty without WebMCP), and `stop`, which removes them.
 */
export function registerTools(tools, { root = globalThis.document, onError = () => {} } = {}) {
  if (!Array.isArray(tools) || !tools.length) fail('pass a list of at least one tool.');
  if (typeof onError !== 'function') fail('onError must be a function.');
  const names = new Set();
  for (const tool of tools) checkTool(tool, names);
  const context = modelContext(root);
  if (!context) return { ready: Promise.resolve([]), stop() {} };

  const controller = new AbortController();
  const handles = [];
  const report = (error, name) => { try { onError(error, name); } catch { /* a reporter never breaks the page */ } };
  const pending = tools.map(tool => {
    let registration;
    // Same-origin only: no exposedTo, so a cross-origin frame never sees these tools.
    try { registration = context.registerTool(browserTool(tool, report), { signal: controller.signal }); }
    catch (error) { report(error, tool.name); return null; }
    return Promise.resolve(registration).then(handle => {
      // Builds before Chromium 150 returned a handle with unregister() instead of honouring the signal.
      if (typeof handle?.unregister === 'function') {
        if (controller.signal.aborted) { try { handle.unregister(); } catch (error) { report(error, tool.name); } } else handles.push({ handle, name: tool.name });
      }
      return tool.name;
    }, error => { report(error, tool.name); return null; });
  });
  return {
    ready: Promise.all(pending).then(accepted => accepted.filter(Boolean)),
    stop() {
      if (controller.signal.aborted) return;
      controller.abort();
      for (const { handle, name } of handles.splice(0)) {
        try { handle.unregister(); } catch (error) { report(error, name); }
      }
    },
  };
}
