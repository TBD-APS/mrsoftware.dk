import { CmsError } from '../vendor/boney/cms-v1/worker.js';

const tenant = 'd700dfea-febb-4673-8587-fa4e57c66ad1';
const endpoint = 'https://stargoscmsp103ca4.queue.core.windows.net';
const requestQueue = '/cms-translate-request/messages';
const resultQueue = '/cms-translate-result/messages';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const maxDecoded = 48 * 1024;
const base64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const errorCodes = ['invalid_request', 'translation_unavailable', 'result_too_large'];
const timeout = () => AbortSignal.timeout(6_000);
const unavailable = () => new CmsError('translation_unavailable');

export const validArgosJobId = value => typeof value === 'string' && uuid.test(value);
export const queueTranslationConfigured = env =>
  env.CMS_ARGOS_QUEUE_ENABLED === 'true' && validArgosJobId(env.CMS_ARGOS_CLIENT_ID) &&
  typeof env.CMS_ARGOS_CLIENT_SECRET === 'string' && env.CMS_ARGOS_CLIENT_SECRET.length > 0;

export function encodeArgosJob(jobId, request) {
  if (!validArgosJobId(jobId)) throw new CmsError('invalid_request');
  const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, jobId, request }));
  if (bytes.length > maxDecoded) throw new CmsError('invalid_request');
  return btoa(String.fromCharCode(...bytes));
}

export function decodeArgosReply(value) {
  if (!value || value.length > 65_536 || !base64.test(value)) return null;
  try {
    const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
    if (bytes.length > maxDecoded) return null;
    const message = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (message?.version !== 1 || !validArgosJobId(message.jobId) || Object.keys(message).length !== 3) return null;
    if (message.error && Object.keys(message.error).length === 1 && errorCodes.includes(message.error.code)) {
      return { jobId: message.jobId, error: message.error.code };
    }
    const translations = message.result?.translations;
    if (!message.result || Object.keys(message.result).length !== 1 || !Array.isArray(translations) ||
        translations.length < 1 || translations.length > 128 ||
        !translations.every(x => typeof x === 'string' && x.length <= 4800 && /\S/u.test(x))) return null;
    return { jobId: message.jobId, translations };
  } catch {
    return null;
  }
}

// Azure returns base64 MessageText and an opaque base64 PopReceipt. Reject
// unexpected XML rather than treating a provider error document as an empty queue.
function oneMessage(xml) {
  const match = xml.trim().match(/^(?:<\?xml[^?]*\?>\s*)?<QueueMessagesList\s*\/?>/);
  if (!match || /<!|&/.test(xml) || xml.length > 70_000) throw unavailable();
  const values = [...xml.matchAll(/<QueueMessage>([\s\S]*?)<\/QueueMessage>/g)];
  if (values.length === 0 && !/<QueueMessage\b/.test(xml) &&
      /(?:<QueueMessagesList\s*\/>|<QueueMessagesList>\s*<\/QueueMessagesList>)$/.test(xml.trim())) return null;
  if (values.length !== 1 || !/<\/QueueMessagesList>$/.test(xml.trim())) throw unavailable();
  const field = name => [...values[0][1].matchAll(new RegExp('<' + name + '>([^<>]*)</' + name + '>', 'g'))];
  const [id, receipt, body] = ['MessageId', 'PopReceipt', 'MessageText'].map(field);
  if ([id, receipt, body].some(x => x.length !== 1) || !validArgosJobId(id[0][1]) ||
      receipt[0][1].length > 512 || !receipt[0][1] || !base64.test(receipt[0][1])) throw unavailable();
  return { id: id[0][1], receipt: receipt[0][1], reply: decodeArgosReply(body[0][1]) };
}

export function createArgosQueue(env, request = fetch) {
  if (!queueTranslationConfigured(env)) throw new CmsError('feature_disabled');
  let session;
  const token = () => session ??= (async () => {
    const response = await request('https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/token', {
      method: 'POST', redirect: 'manual', signal: timeout(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials', client_id: env.CMS_ARGOS_CLIENT_ID,
        client_secret: env.CMS_ARGOS_CLIENT_SECRET, scope: 'https://storage.azure.com/.default',
      }),
    });
    if (response.status !== 200) throw unavailable();
    const data = await response.json();
    if (typeof data?.access_token !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(data.access_token) ||
        data.access_token.length > 16_384 || data.token_type?.toLowerCase() !== 'bearer') throw unavailable();
    return data.access_token;
  })();
  async function send(path, method, body, expected) {
    try {
      const response = await request(endpoint + path, {
        method, redirect: 'manual', signal: timeout(),
        headers: {
          Authorization: 'Bearer ' + await token(), 'x-ms-version': '2023-11-03',
          'x-ms-date': new Date().toUTCString(), ...(body && { 'Content-Type': 'application/xml; charset=utf-8' }),
        },
        ...(body && { body }),
      });
      if (response.status !== expected) throw unavailable();
      return response;
    } catch { throw unavailable(); }
  }
  return {
    async submit(encoded) {
      if (!encoded || encoded.length > 65_536 || !base64.test(encoded)) throw new CmsError('invalid_request');
      await send(requestQueue + '?messagettl=900', 'POST', '<QueueMessage><MessageText>' + encoded + '</MessageText></QueueMessage>', 201);
    },
    async receive() {
      const response = await send(resultQueue + '?numofmessages=1&visibilitytimeout=30', 'GET', null, 200);
      try { return oneMessage(await response.text()); } catch { throw unavailable(); }
    },
    async acknowledge({ id, receipt }) {
      if (!validArgosJobId(id) || typeof receipt !== 'string' || receipt.length > 512 || !receipt || !base64.test(receipt)) throw unavailable();
      await send(resultQueue + '/' + id + '?popreceipt=' + encodeURIComponent(receipt), 'DELETE', null, 204);
    },
  };
}
