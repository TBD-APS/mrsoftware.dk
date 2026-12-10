export class ApiError extends Error {
  constructor(message, status = 0, code, unsent) { super(message); this.status = status; this.code = code; this.unsent = unsent; }
}
// The access token lives in an HttpOnly cookie for 15 minutes. When a request comes
// back 401, renew it once through /auth/refresh and repeat the request. A Web Lock keeps
// tabs from renewing at the same time: Authy revokes a refresh token that is used twice.
let renewal;
export function renewSession() {
  renewal ??= (async () => {
    const renew = async () => {
      const response = await fetch('/auth/refresh', {
        method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'MRSoftware' }, signal: AbortSignal.timeout(15_000),
      });
      return response.status === 204;
    };
    try { return await (navigator.locks ? navigator.locks.request('mr-backoffice-session', renew) : renew()); }
    catch { return false; }
    finally { setTimeout(() => { renewal = undefined; }, 1_000); }
  })();
  return renewal;
}

// fetch() for private routes: renews the session once after a 401.
export async function sessionFetch(input, init = {}) {
  const response = await fetch(input, { credentials: 'same-origin', ...init });
  if (response.status !== 401 || init.body instanceof ReadableStream || !await renewSession()) return response;
  return fetch(input, { credentials: 'same-origin', ...init });
}

export async function apiJson(path, { method = 'GET', body, signal, timeoutMs = 15_000 } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await sessionFetch(path, {
      method, credentials: 'same-origin', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new ApiError('Could not connect. Please try again.'); }
  let result;
  try { result = await response.json(); } catch { throw new ApiError('The server could not complete the request. Please try again.', response.status); }
  if (!response.ok) throw new ApiError(typeof result.error === 'string' ? result.error : 'Please try again.', response.status, result.code ?? result.error?.code, result.unsent);
  return result;
}
