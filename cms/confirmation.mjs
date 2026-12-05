import { CmsError } from '../vendor/boney/cms-v1/worker.js';

const ttlSeconds = 600;
const encoder = new TextEncoder();
const fromHex = hex => Uint8Array.from(hex.match(/../g), byte => Number.parseInt(byte, 16));

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

export function createConfirmation(secret, identity) {
  async function signingKey() {
    if (typeof secret !== 'string' || secret.length !== 64 || !/^[0-9a-f]+$/.test(secret)) {
      throw new CmsError('confirmation_unavailable');
    }
    return crypto.subtle.importKey('raw', fromHex(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  }
  const payload = (intent, expires) => encoder.encode(JSON.stringify(['website-cms-v1', identity, expires, canonical(intent)]));

  return {
    async issue(intent) {
      const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
      const signature = await crypto.subtle.sign('HMAC', await signingKey(), payload(intent, expires));
      const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
      return { confirmationToken: `v1.${expires}.${hex}`, expiresAt: new Date(expires * 1000).toISOString() };
    },
    async verify(intent, token) {
      const match = typeof token === 'string' && /^v1\.(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
      if (!match || !await crypto.subtle.verify('HMAC', await signingKey(), fromHex(match[2]), payload(intent, Number(match[1])))) {
        throw new CmsError('confirmation_invalid');
      }
      if (Number(match[1]) <= Math.floor(Date.now() / 1000)) {
        throw new CmsError('confirmation_expired');
      }
    },
  };
}
