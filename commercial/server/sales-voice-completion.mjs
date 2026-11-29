import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { VoiceBudgetLedger } from '@mr-software/voice/cloudflare';

import { SALES_VOICE_MODEL as model, SALES_VOICE_CONVERSATION_HEADER } from './sales-voice-contract.mjs';
const encoder = new TextEncoder();
const unavailable = 'Jeg kan ikke hjælpe lige nu. Intet er gemt.';
const propose = 'set_follow_up';
const callId = /^[a-zA-Z0-9_-]{1,80}$/;
const systemPrompt = 'Du er en dansk salgsassistent. Brug kun set_follow_up til at foreslå en klart ønsket dato på den allerede valgte salgsmulighed, og brug aldrig et kundenavn eller id. Spørg ved tvivl. Sig aldrig at noget er gemt; datoen bekræftes i brugerfladen. Svar kort på dansk.';
const tools = [{ type: 'function', function: { name: propose, description: 'Vis en dato til brugerens godkendelse; gemmer ikke.',
  parameters: { type: 'object', additionalProperties: false, required: ['date'], properties: {
    date: { type: 'string', description: 'YYYY-MM-DD, i dag, i morgen eller på efterfulgt af en dansk ugedag' },
  } } } }];

function argumentsFor(value) {
  try {
    const v = typeof value === 'string' && value.length <= 256 ? JSON.parse(value) : value;
    if (!v || typeof v !== 'object' || Object.keys(v).length !== 1 ||
      typeof v.date !== 'string' ||
      !/^([0-9]{4}-[0-9]{2}-[0-9]{2}|i dag|i morgen|på (søndag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag))$/.test(v.date)) return null;
    if (/^[0-9]/.test(v.date)) {
      const d = new Date(v.date + 'T00:00:00Z');
      if (v.date < '1000-01-01' || !Number.isFinite(+d) || d.toISOString().slice(0,10) !== v.date) return null;
    }
    return JSON.stringify({ date: v.date });
  } catch { return null; }
}

async function authorized(request, secret) {
  const provided = request.headers.get('authorization');
  if (typeof secret !== 'string' || secret.length < 32 || !provided || provided.length > 512) return false;
  const digest = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
  const [actual, expected] = await Promise.all([digest(provided), digest('Bearer ' + secret)]);
  return timingSafeEqual(new Uint8Array(actual), new Uint8Array(expected));
}

async function inputFor(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let bytes = 0, chunks = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16_384) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (!Array.isArray(body?.messages) || body.messages.length > 24 ||
      (body.stream !== undefined && typeof body.stream !== 'boolean')) return null;
    const messages = [{ role: 'system', content: systemPrompt }];
    let outstanding = null;
    const used = new Set();
    for (const turn of body.messages) {
      if (!turn || typeof turn !== 'object') return null;
      if (turn.role === 'system' && !outstanding) continue;
      if (outstanding) {
        if (turn.role !== 'tool' || turn.tool_call_id !== outstanding ||
            typeof turn.content !== 'string' || turn.content.length > 512) return null;
        // Accept the correlation, not arbitrary instructions or identifiers from the tool result.
        messages.push({ role: 'tool', tool_call_id: outstanding, content: 'Kontrollér datoen i brugerfladen. Intet er gemt.' });
        outstanding = null;
      } else if (turn.role === 'assistant' && Array.isArray(turn.tool_calls)) {
        const [tool] = turn.tool_calls;
        const args = argumentsFor(tool?.function?.arguments);
        if (turn.tool_calls.length !== 1 || typeof tool?.id !== 'string' || !callId.test(tool.id) ||
          used.has(tool.id) || tool.type !== 'function' || tool.function?.name !== propose || !args) return null;
        outstanding = tool.id;
        used.add(tool.id);
        messages.push({ role: 'assistant', content: null, tool_calls: [{ id: tool.id, type: 'function', function: { name: propose, arguments: args } }] });
      } else if (['assistant', 'user'].includes(turn.role) && typeof turn.content === 'string' && turn.content.trim()) {
        messages.push({ role: turn.role, content: turn.content });
      } else return null;
    }
    if (outstanding || !messages.some(turn => turn.role === 'user') ||
      encoder.encode(JSON.stringify({ messages, tools })).byteLength > 12_000) return null;
    return { messages, stream: body.stream === true };
  } catch { return null; }
  finally { reader.releaseLock(); }
}

function format(stream, result) {
  const id = 'chatcmpl-' + crypto.randomUUID();
  const created = Math.floor(Date.now() / 1000);
  const finish = result.tool ? 'tool_calls' : 'stop';
  const message = result.tool ? { role: 'assistant', content: null, tool_calls: [result.tool] }
    : { role: 'assistant', content: result.text };
  const common = { id, created, model };
  const headers = { 'Cache-Control': 'no-store' };
  if (!stream) return Response.json({ ...common, object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: finish }] }, { headers });
  const chunk = (delta, finish_reason = null) => 'data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk',
    choices: [{ index: 0, delta, finish_reason }] }) + '\n\n';
  const delta = result.tool ? { tool_calls: [{ index: 0, ...result.tool }] } : { content: result.text };
  return new Response(chunk({ role: 'assistant' }) + chunk(delta) + chunk({}, finish) + 'data: [DONE]\n\n', {
    headers: { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8' },
  });
}

// Only an isolated broker with the same ledger as voice admission may expose this.
// The model can emit a proposal, never execute a sales action.
export async function salesVoiceCompletion(request, { config, secret, ai, storage }) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!(await authorized(request, secret))) return new Response(null, { status: 401 });
  if (config?.mode !== 'workers-ai-v1' || !ai) return new Response(null, { status: 503 });
  const conversationId = request.headers.get(SALES_VOICE_CONVERSATION_HEADER);
  if (!conversationId || !/^conv_[a-zA-Z0-9]{1,180}$/.test(conversationId)) return new Response(null, { status: 400 });
  const input = await inputFor(request);
  if (!input) return new Response(null, { status: 400 });
  const ledger = new VoiceBudgetLedger(storage);
  const allocation = ledger.reserveLlmCall(conversationId, config);
  if (!allocation) return format(input.stream, { text: unavailable });
  let result = { text: unavailable };
  try {
    const reply = await ai.run(model, { messages: input.messages, tools: tools.map(tool => tool.function), max_tokens: 180, temperature: 0.2, stream: false });
    if (Array.isArray(reply?.tool_calls) && reply.tool_calls.length) {
      const [call] = reply.tool_calls;
      const args = argumentsFor(call?.function?.arguments ?? call?.arguments);
      if (reply.tool_calls.length === 1 && (call?.function?.name ?? call?.name) === propose && args) {
        result = { tool: { id: 'call_' + crypto.randomUUID(), type: 'function', function: { name: propose, arguments: args } } };
      }
    } else if (typeof reply?.response === 'string' && reply.response.trim()) {
      result = { text: reply.response.trim().slice(0, 500).replace(/[\uD800-\uDBFF]$/u, '') };
    }
  } catch { /* Do not leak provider errors or retry outside ledger admission. */ }
  finally {
    try { ledger.finishLlmCall(allocation); } catch { /* Keep unresolved spend reserved. */ }
  }
  return format(input.stream, result);
}
