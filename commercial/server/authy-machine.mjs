// A product's own machine key for Authy: an ES256 (P-256) private key kept in the
// server's secret store. It signs one short assertion at a time and is never exported.
export function authyMachineSigner(source) {
  if (typeof source !== 'string' || source.length > 16384) throw new TypeError('An Authy machine key must be a private P-256 key.');
  let jwk;
  try { jwk = JSON.parse(source); } catch { /* The text itself must never reach an error message. */ }
  if (jwk?.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.d || (jwk.use !== undefined && jwk.use !== 'sig') || (jwk.alg !== undefined && jwk.alg !== 'ES256')) {
    throw new TypeError('An Authy machine key must be a private P-256 key.');
  }
  return { async sign(input, signal) {
    signal.throwIfAborted();
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, input);
    signal.throwIfAborted();
    return new Uint8Array(signature);
  } };
}
