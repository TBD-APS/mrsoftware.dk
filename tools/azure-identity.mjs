// Azure's own endpoint in the container app answers with a storage token for the app's identity. Nothing here is a secret of ours.
export function identityToken(clientId, { endpoint, header, fetcher, now }) {
  let token, expires = 0, flight;
  const load = async () => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ resource: 'https://storage.azure.com/', 'api-version': '2019-08-01', client_id: clientId });
    const response = await fetcher(url, { headers: { 'X-IDENTITY-HEADER': header }, redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('The site identity did not get a storage token.');
    const body = await response.json();
    const until = Number(body.expires_on) * 1000;
    if (typeof body.access_token !== 'string' || !Number.isFinite(until)) throw new Error('The site identity got an unreadable token.');
    [token, expires] = [body.access_token, until];
  };
  return async () => {
    if (now() > expires - 5 * 60_000) await (flight ??= load().finally(() => { flight = undefined; }));
    return token;
  };
}
