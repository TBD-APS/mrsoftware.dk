import { VOICE_SESSION_SECONDS } from '@mr-software/voice';
import { parseVoiceBudgetPolicy } from '@mr-software/voice/server';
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
