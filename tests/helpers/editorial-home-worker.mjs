// Test-only Worker entrypoint. Identity, grants and storage are synthetic and process-local.
import { createHomeEditorialCms, editorialScope, withEditorialHome } from '../../cms/editorial-home.mjs';
import english from '../../index.html';
import danish from '../../da/index.html';

const state = new Map();
let offline = false;
const cms = createHomeEditorialCms({
  async read(document) {
    if (offline) throw new Error('synthetic store offline');
    return state.get(document.entry);
  },
  async compareExchange(document, expected, next) {
    if ((state.get(document.entry)?.version ?? null) !== expected) return false;
    state.set(document.entry, next);
    return true;
  },
}, () => true);
const staticPage = request => new Response(request.method === 'HEAD' ? null :
  new URL(request.url).pathname === '/da/' ? danish : english, {
  headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"static-version"' },
});
// Independently constructed renderer instances share the same authoritative store.
const readers = new Map(['first', 'second', 'cold'].map(name => [name, withEditorialHome(staticPage, cms)]));
const reader = Object.freeze({ subject: 'synthetic-reader', scope: editorialScope, permissions: ['read'] });
const editor = Object.freeze({ subject: 'synthetic-editor', scope: editorialScope, permissions: ['read', 'edit'] });
const publisher = Object.freeze({ subject: 'synthetic-publisher', scope: editorialScope, permissions: ['read', 'publish'] });
const grants = new Map([['reader', reader], ['editor', editor], ['publisher', publisher]]);

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/__fixture/corrupt' && request.method === 'POST') {
      state.get('home-hero').published = 'missing';
      return new Response(null, { status: 204 });
    }
    if (pathname === '/__fixture/unavailable' && request.method === 'POST') {
      offline = true;
      return new Response(null, { status: 204 });
    }
    if (pathname === '/__fixture/available' && request.method === 'POST') {
      offline = false;
      return new Response(null, { status: 204 });
    }
    if (!pathname.startsWith('/__fixture/')) {
      const renderer = readers.get(request.headers.get('X-Fixture-Reader') ?? 'first');
      return renderer(request);
    }
    try {
      const [, , protocol, operation] = pathname.split('/');
      const args = await request.json();
      const grant = async () => grants.get(request.headers.get('Authorization'));
      const result = protocol === 'api'
        ? await cms.callApi(operation, args, grant)
        : await cms.callMcp(operation, args, grant, request.headers.get('X-Fixture-Confirmed') === 'yes');
      return Response.json(result);
    } catch (error) {
      return Response.json({ error: { code: error.code } }, { status: 400 });
    }
  },
};
