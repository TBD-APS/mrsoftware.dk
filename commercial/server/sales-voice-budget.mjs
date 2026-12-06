import { VOICE_SESSION_SECONDS } from '@mr-software/voice';
import { VoiceBudgetLedger } from '@mr-software/voice/cloudflare';
import { issueBudgetedConversationToken } from '@mr-software/voice/server';
import { voiceSettings } from './sales-voice.mjs';
import { salesVoiceCompletion } from './sales-voice-completion.mjs';
import { secondSessionBinding, secondSessionEligible, secondSessionSql } from './sales-voice-retry.mjs';

// The isolated Worker stays route-less. Both signed-in admission and the
// authorized provider callback use the same SQLite object in the pilot.
export class SalesVoiceBudget {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/model/v1/chat/completions') {
      return salesVoiceCompletion(request, {
        config: voiceSettings(this.env), secret: this.env.SALES_VOICE_CALLBACK_SECRET,
        ai: this.env.SALES_VOICE_AI, storage: this.state.storage,
      });
    }
    if (request.method !== 'POST' || path !== '/session') return new Response(null, { status: 404 });
    const now = Date.now();
    const config = voiceSettings(this.env, now);
    if (!config || typeof this.env.SALES_VOICE_API_KEY !== 'string' || !this.env.SALES_VOICE_API_KEY.trim() ||
        request.headers.get('x-sales-voice-agent') !== config.agentId ||
        request.headers.get('x-sales-voice-version') !== config.versionId) return new Response(null, { status: 503 });
    if (config.mode === 'workers-ai-v1' &&
        (!this.env.SALES_VOICE_AI || (this.env.SALES_VOICE_CALLBACK_SECRET?.length ?? 0) < 32)) {
      return new Response(null, { status: 503 });
    }
    // Pin spend to the UTC month. Do not permit an admission whose token and
    // full call window cross the boundary, even when the price policy runs longer.
    const date = new Date(now);
    const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    if (now + VOICE_SESSION_SECONDS * 1000 >= nextMonth) return new Response(null, { status: 503 });
    const ledger = new VoiceBudgetLedger(this.state.storage);
    if (config.mode === 'workers-ai-v1') {
      ledger.closeControlledWindows(now);
      // Even a failed provider response consumes its reservation. Check and
      // reserve synchronously before awaiting the provider.
      const prior = this.state.storage.sql.exec(
        'SELECT id FROM voice_budget_reservations WHERE agent_id = ? AND version_id = ? LIMIT 1',
        config.agentId, config.versionId).toArray();
      if (prior.length && (this.env[secondSessionBinding] !== 'true' || !secondSessionEligible(
        this.state.storage.sql.exec(secondSessionSql, config.agentId, config.versionId, now).one()
      ))) return new Response(null, { status: 429 });
    }
    const reservation = ledger.reserve(config, now);
    if (!reservation) return new Response(null, { status: 429 });
    try {
      const { token, conversationId, windowEnd } = await issueBudgetedConversationToken({
        apiKey: this.env.SALES_VOICE_API_KEY, agentId: config.agentId, versionId: config.versionId,
      }, Math.min(config.validUntil, nextMonth));
      if (config.mode === 'workers-ai-v1') ledger.attachControlled(reservation, conversationId, windowEnd);
      else ledger.attach(reservation, conversationId);
      // This slice conservatively counts the whole approved maximum per call.
      return Response.json({ token, maxSeconds: VOICE_SESSION_SECONDS }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      ledger.block(reservation, 'unidentified-token');
      return new Response(null, { status: 503 });
    }
  }
}
