import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { authyCustomerFixture } from './authy-customer.mjs';

const filey = 'https://filey.mrsoftware.dk/api/approved-pictures';
const sample = new URL('../../assets/hero/editorial/home-compact.cc7ae4466ecd.webp', import.meta.url);

// A synthetic Filey behind a synthetic Authy machine connection. It answers the three routes
// in Filey's docs/approved-pictures.md and refuses a request without this connection's token.
export async function fileyPicturesFixture({ names = ['authy-2-roller-da.webp', 'authy-2-roller-en.webp', 'authy-3-forhold-da.webp'], files = {} } = {}) {
  const authy = authyCustomerFixture();
  const { AUTHY_FEATURE_MACHINE_CLIENT_ID: client, AUTHY_FEATURE_AUDIENCE: audience, AUTHY_FEATURE_CONNECTION_ID: connection, AUTHY_FEATURE_PRIVATE_JWK: key } = authy.settings;
  const standard = await readFile(sample);
  const pictures = names.map((name, index) => {
    const bytes = files[name] ?? standard;
    return { bytes, item: {
      id: name.replace(/\.\w+$/u, '') + '-0000000' + index, name, contentType: name.endsWith('.png') ? 'image/png' : 'image/webp', bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), width: 1120, height: 700, approvedAt: `2026-12-${String(14 - index % 10).padStart(2, '0')}T09:00:00Z`, preview: true,
    } };
  });
  const state = { offline: false, wrongBytes: false, requests: [], pictures, authy: authy.state };
  const plain = text => text.normalize('NFC').toLowerCase().replaceAll('ø', 'oe').replaceAll('å', 'aa').replaceAll('æ', 'ae');
  const transport = async request => {
    if (request.url === 'https://authy.mrsoftware.dk/token') return authy.transport(request);
    assert.ok(request.url.startsWith(filey), 'Unexpected request to ' + request.url);
    assert.equal(request.method, 'GET');
    const token = /^Bearer (.+)$/u.exec(request.headers.get('Authorization') ?? '')?.[1];
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    assert.equal(claims.aud, audience);
    assert.equal(claims.authy_connection, connection);
    const url = new URL(request.url);
    state.requests.push(url.pathname.slice('/api/approved-pictures'.length) + url.search);
    if (state.offline) return new Response('synthetic-private-filey-detail', { status: 503 });
    if (state.authy.revoked) return new Response(null, { status: 401 });
    const [, id, part] = url.pathname.slice('/api/approved-pictures'.length).split('/');
    if (!id) {
      const words = plain(url.searchParams.get('q') ?? '').split(/\s+/u).filter(Boolean);
      const found = state.pictures.filter(({ item }) => !words.length || words.some(word => plain(item.name).includes(word)));
      return Response.json({ items: found.slice(0, 12).map(({ item }) => item), total: found.length });
    }
    const picture = state.pictures.find(({ item }) => item.id === id);
    if (!picture) return new Response(null, { status: 404 });
    if (part === 'preview') return new Response(picture.preview ?? standard, { headers: { 'Content-Type': 'image/webp' } });
    return new Response(state.wrongBytes ? Buffer.concat([picture.bytes, Buffer.from('x')]) : picture.bytes,
      { headers: { 'Content-Type': picture.item.contentType, 'X-Filey-Sha256': picture.item.sha256 } });
  };
  const settings = { CMS_FILEY_MACHINE_CLIENT_ID: client, CMS_FILEY_AUDIENCE: audience, CMS_FILEY_CONNECTION_ID: connection, CMS_FILEY_PRIVATE_JWK: key };
  return { state, settings, transport };
}
