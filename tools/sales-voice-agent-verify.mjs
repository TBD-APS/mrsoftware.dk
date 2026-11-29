import {
  SALES_VOICE_CONVERSATION_HEADER, SALES_VOICE_MODEL, SALES_VOICE_PROVIDER_BASE,
} from '../commercial/server/sales-voice-contract.mjs';

export function assertMeteredSalesAgent(agent, agentId, versionId, secretId, voiceMicrousd) {
  const { conversation_config: voice, platform_settings: platform } = agent ?? {};
  const prompt = voice?.agent?.prompt;
  const custom = prompt?.custom_llm;
  const headers = Object.entries(custom?.request_headers ?? {});
  const placeholder = headers.length === 1 && headers[0][0].toLowerCase() === SALES_VOICE_CONVERSATION_HEADER
    ? headers[0][1] : null;
  const overrides = platform?.overrides?.conversation_config_override;
  const privateDanish = agent?.agent_id === agentId && agent.version_id === versionId &&
    /^agtbrch_[a-zA-Z0-9]+$/.test(agent.branch_id ?? '') && agent.branch_id !== agent.main_branch_id &&
    platform?.auth?.enable_auth === true &&
    !platform.auth.shareable_token && voice?.conversation?.max_duration_seconds === 120 &&
    voice?.agent?.language === 'da';
  const burst = platform?.call_limits?.bursting_enabled;
  // Creator's verified rate: USD 0.08/min, or USD 0.16/min in burst.
  // Budget this private two-minute call conservatively without changing Main.
  const voiceCeiling = burst === true ? 400_000 : burst === false ? 250_000 : Infinity;
  // The exact configuration must be read back; never accept an estimate or a
  // fallback that our own ledger cannot observe. A mismatched header fails closed.
  const providerConversationHeader = placeholder?.variable_name === 'system__conversation_id' &&
    Object.keys(placeholder).length === 1;
  if (!privateDanish || !Number.isSafeInteger(voiceMicrousd) || voiceMicrousd < voiceCeiling || overrides?.agent?.prompt?.llm || overrides?.conversation?.text_only ||
      (agent?.phone_numbers?.length ?? 0) || Object.keys(agent?.workflow?.nodes ?? {}).length || prompt?.llm !== 'custom-llm' || custom?.url !== SALES_VOICE_PROVIDER_BASE ||
      custom?.api_type !== 'chat_completions' || custom?.model_id !== SALES_VOICE_MODEL ||
      !secretId || custom?.api_key?.secret_id !== secretId || !providerConversationHeader ||
      prompt?.backup_llm_config?.preference !== 'disabled' ||
      (prompt.backup_llm_config.order?.length ?? 0) !== 0 ||
      !Number.isSafeInteger(prompt.max_tokens) || prompt.max_tokens < 1 || prompt.max_tokens > 180 ||
      platform?.privacy?.record_voice !== false ||
      voice?.conversation?.text_only !== false ||
      !Array.isArray(prompt.knowledge_base) || prompt.knowledge_base.length !== 0) {
    throw Error('The pinned voice candidate does not match the private, metered, no-fallback configuration or approved voice ceiling');
  }
}

export function assertUnroutedSalesBranch(branch, agentId, branchId) {
  if (branch?.id !== branchId || branch.agent_id !== agentId || branch.current_live_percentage !== 0 || branch.is_archived !== false) {
    throw Error('The metered agent candidate branch must be active with zero routed traffic');
  }
}
