export const SALES_VOICE_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const SALES_VOICE_PROVIDER_PATH = '/api/sales-voice-model/v1/chat/completions';
export const SALES_VOICE_PROVIDER_BASE = 'https://demos.mrsoftware.dk/api/sales-voice-model/v1';
export const SALES_VOICE_PROVIDER_URL = SALES_VOICE_PROVIDER_BASE + '/chat/completions';
export const SALES_VOICE_CONVERSATION_HEADER = 'x-sales-voice-conversation';
export const SALES_VOICE_PILOT_MAX_MS = 12 * 60 * 60 * 1000;
