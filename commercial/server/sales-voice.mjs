import { VOICE_SESSION_SECONDS } from '@mr-software/voice';
import { parseVoiceBudgetPolicy } from '@mr-software/voice/server';
import { SALES_VOICE_CONVERSATION_HEADER } from './sales-voice-contract.mjs';
import { HttpError } from './validation.mjs';

const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,180}$/.test(value);
const offline = () => new HttpError(503, 'Salgsassistenten er ikke tilsluttet.');
const pool = 'mrsoftware-sales-voice';

export function voiceSettings(env, now = Date.now()) {
  const agentId = env.SALES_VOICE_AGENT_ID;
  const versionId = env.SALES_VOICE_AGENT_VERSION;
  if (env.SALES_ASSISTANT_ACTIONS_ENABLED !== 'true' ||
      !identifier(agentId) || !identifier(versionId) || !env.SALES_VOICE_BUDGET) return null;
  const policy = parseVoiceBudgetPolicy({
    agentId, versionId, monthlyBudgetUsd: env.SALES_VOICE_MONTHLY_USD, policy: env.SALES_VOICE_REVIEWED_POLICY,
  }, now);
  return policy ? { ...policy, agentId, versionId } : null;
}

export function salesVoiceAvailable(env, email, opportunityId) {
  const config = voiceSettings(env);
  if (!config) return false;
  if (config.mode !== 'workers-ai-v1') return true; // Legacy fixture only; the protected release rejects this mode.
  return typeof env.SALES_VOICE_PILOT_EMAIL === 'string' && email === env.SALES_VOICE_PILOT_EMAIL &&
    identifier(env.SALES_VOICE_PILOT_OPPORTUNITY) &&
    (opportunityId === undefined || opportunityId === env.SALES_VOICE_PILOT_OPPORTUNITY);
}

function broker(env) {
  const namespace = env.SALES_VOICE_BUDGET;
  return namespace.get(namespace.idFromName(pool));
}

export async function forwardSalesVoiceCompletion(request, env) {
  const disabled = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (voiceSettings(env)?.mode !== 'workers-ai-v1' ||
      request.method !== 'POST' || request.headers.has('origin') || !request.headers.has('authorization')) return disabled();
  const headers = new Headers();
  for (const key of ['authorization', 'content-type', SALES_VOICE_CONVERSATION_HEADER]) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  try {
    const response = await broker(env).fetch('https://sales-voice.internal/model/v1/chat/completions', {
      method: 'POST', headers, body: request.body, redirect: 'manual',
    });
    if (response.status >= 300 && response.status < 400) throw new Error('Unexpected broker redirect');
    return response;
  } catch { return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

export async function openSalesVoice(env, email, opportunityId) {
  if (!salesVoiceAvailable(env, email, opportunityId)) throw offline();
  try {
    const response = await broker(env).fetch('https://sales-voice.internal/session', {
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
