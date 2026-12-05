import {
  SALES_VOICE_CONVERSATION_HEADER, SALES_VOICE_MODEL, SALES_VOICE_PROVIDER_BASE,
} from '../commercial/server/sales-voice-contract.mjs';

// ElevenLabs returns a lone start node with no edges for every agent, even
// one that has never had a workflow. Anything more is a real workflow.
function emptyWorkflow(workflow) {
  const nodes = Object.values(workflow?.nodes ?? {});
  return Object.keys(workflow?.edges ?? {}).length === 0 && Object.keys(workflow?.subgraphs ?? {}).length === 0 &&
    nodes.length <= 1 && nodes.every(node => node?.type === 'start' && (node.edge_order?.length ?? 0) === 0);
}

export function assertMeteredSalesAgent(agent, agentId, versionId, secretId, voiceMicrousd) {
  const { conversation_config: voice, platform_settings: platform } = agent ?? {};
  const prompt = voice?.agent?.prompt;
  const custom = prompt?.custom_llm;
  const headers = Object.entries(custom?.request_headers ?? {});
  const placeholder = headers.length === 1 && headers[0][0].toLowerCase() === SALES_VOICE_CONVERSATION_HEADER
    ? headers[0][1] : null;
  const overrides = platform?.overrides?.conversation_config_override;
  const burst = platform?.call_limits?.bursting_enabled;
  // Creator's verified rate: USD 0.08/min, or USD 0.16/min in burst.
  // Budget this private two-minute call conservatively without changing Main.
  const voiceCeiling = burst === true ? 400_000 : burst === false ? 250_000 : Infinity;
  // The exact configuration must be read back; never accept an estimate or a
  // fallback that our own ledger cannot observe. A mismatched header fails closed.
  const providerConversationHeader = placeholder?.variable_name === 'system__conversation_id' &&
    Object.keys(placeholder).length === 1;
  // Each entry names a check that fails. The names are safe to log; values are not.
  const failed = Object.entries({
    'pinned version': agent?.agent_id !== agentId || agent?.version_id !== versionId,
    'candidate branch': !/^agtbrch_[a-zA-Z0-9]+$/.test(agent?.branch_id ?? '') || agent.branch_id === agent.main_branch_id,
    'private auth': platform?.auth?.enable_auth !== true || !!platform.auth.shareable_token,
    'max duration': voice?.conversation?.max_duration_seconds !== 120,
    language: voice?.agent?.language !== 'da',
    'voice ceiling': !Number.isSafeInteger(voiceMicrousd) || voiceMicrousd < voiceCeiling,
    'llm override': !!overrides?.agent?.prompt?.llm,
    'text-only override': !!overrides?.conversation?.text_only,
    'phone numbers': (agent?.phone_numbers?.length ?? 0) !== 0,
    workflow: !emptyWorkflow(agent?.workflow),
    'custom llm': prompt?.llm !== 'custom-llm',
    'provider url': custom?.url !== SALES_VOICE_PROVIDER_BASE,
    'api type': custom?.api_type !== 'chat_completions',
    model: custom?.model_id !== SALES_VOICE_MODEL,
    'provider secret': !secretId || custom?.api_key?.secret_id !== secretId,
    'conversation header': !providerConversationHeader,
    'backup llm': prompt?.backup_llm_config?.preference !== 'disabled' || (prompt.backup_llm_config.order?.length ?? 0) !== 0,
    'max tokens': !Number.isSafeInteger(prompt?.max_tokens) || prompt.max_tokens < 1 || prompt.max_tokens > 180,
    'voice recording': platform?.privacy?.record_voice !== false,
    'text only': voice?.conversation?.text_only !== false,
    'knowledge base': !Array.isArray(prompt?.knowledge_base) || prompt.knowledge_base.length !== 0,
  }).filter(([, fails]) => fails).map(([name]) => name);
  if (failed.length) {
    throw Error('The pinned voice candidate does not match the private, metered, no-fallback configuration or approved voice ceiling' +
      ` (failed: ${failed.join(', ')})`);
  }
}

export function assertUnroutedSalesBranch(branch, agentId, branchId) {
  if (branch?.id !== branchId || branch.agent_id !== agentId || branch.current_live_percentage !== 0 || branch.is_archived !== false) {
    throw Error('The metered agent candidate branch must be active with zero routed traffic');
  }
}
