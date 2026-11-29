import { VOICE_SESSION_SECONDS } from '@mr-software/voice';
import { VoiceBudgetLedger } from '@mr-software/voice/cloudflare';
import { issueBudgetedConversationToken, parseVoiceBudgetPolicy } from '@mr-software/voice/server';
import { HttpError } from './validation.mjs';

const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,180}$/.test(value);
const offline = () => new HttpError(503, 'Salgsassistenten er ikke tilsluttet.');
const pool = 'mrsoftware-sales-voice';

function voiceSettings(env, now = Date.now()) {
  const agentId = env.SALES_VOICE_AGENT_ID;
  const versionId = env.SALES_VOICE_AGENT_VERSION;
  if (env.SALES_ASSISTANT_ACTIONS_ENABLED !== 'true' ||
      !identifier(agentId) || !identifier(versionId) || !env.SALES_VOICE_BUDGET) return null;
  const policy = parseVoiceBudgetPolicy({
    agentId, versionId, monthlyBudgetUsd: env.SALES_VOICE_MONTHLY_USD, policy: env.SALES_VOICE_REVIEWED_POLICY,
  }, now);
  return policy && !policy.mode ? { ...policy, agentId, versionId } : null;
}

export function salesVoiceAvailable(env) { return Boolean(voiceSettings(env)); }

export async function openSalesVoice(env) {
  if (!salesVoiceAvailable(env)) throw offline();
  try {
    const namespace = env.SALES_VOICE_BUDGET;
    const response = await namespace.get(namespace.idFromName(pool)).fetch('https://sales-voice.internal/session', {
      method: 'POST',
      headers: {
        'x-sales-voice-agent': env.SALES_VOICE_AGENT_ID,
        'x-sales-voice-version': env.SALES_VOICE_AGENT_VERSION,
      },
    });
    if (response.status === 429) throw new HttpError(429, 'Salgsassistentens budget er opbrugt eller afventer afstemning.');
    if (!response.ok) throw offline();
    const { token, maxSeconds } = await response.json();
    if (typeof token !== 'string' || !token || maxSeconds !== VOICE_SESSION_SECONDS) throw offline();
    return { token, maxSeconds };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw offline();
  }
}

// Internal-only. The public Worker has no route to the object other than the
// signed-in admission above. The same SQLite object reserves budget for all users.
export class SalesVoiceBudget {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(request) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/session') return new Response(null, { status: 404 });
    const now = Date.now();
    const config = voiceSettings(this.env, now);
    if (!config || typeof this.env.SALES_VOICE_API_KEY !== 'string' || !this.env.SALES_VOICE_API_KEY.trim() ||
        request.headers.get('x-sales-voice-agent') !== config.agentId ||
        request.headers.get('x-sales-voice-version') !== config.versionId) return new Response(null, { status: 503 });
    // Pin spend to the UTC month. Do not permit an admission whose token and
    // full call window cross the boundary, even when the price policy runs longer.
    const date = new Date(now);
    const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    if (now + VOICE_SESSION_SECONDS * 1000 >= nextMonth) return new Response(null, { status: 503 });
    const ledger = new VoiceBudgetLedger(this.state.storage);
    const reservation = ledger.reserve(config, now);
    if (!reservation) return new Response(null, { status: 429 });
    try {
      const { token, conversationId } = await issueBudgetedConversationToken({
        apiKey: this.env.SALES_VOICE_API_KEY, agentId: config.agentId, versionId: config.versionId,
      }, Math.min(config.validUntil, nextMonth));
      ledger.attach(reservation, conversationId);
      // This slice conservatively counts the whole approved maximum per call.
      return Response.json({ token, maxSeconds: VOICE_SESSION_SECONDS }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      ledger.block(reservation, 'unidentified-token');
      return new Response(null, { status: 503 });
    }
  }
}
