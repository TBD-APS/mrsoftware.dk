# The Room CMS Session Renewal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Renew an expired Room CMS session once and replay the interrupted JSON or media request once, without losing edited content.

**Architecture:** Add a private fetch wrapper in the existing Room browser editor. A shared in-flight renewal and the `the-room-cms-session` Web Lock serialize refresh-token use; the existing request functions retain their public signatures and error handling.

**Tech Stack:** Browser JavaScript ES modules, Fetch API, Web Locks API, Node.js `node:test`, Playwright.

## Global Constraints

- Use Node.js 22; CI pins 22.23.5.
- Only HTTP 401 starts renewal, only HTTP 204 accepts it, and only one replay is allowed.
- Refresh uses `POST /auth/room-cms/refresh`, `credentials: 'same-origin'`, `cache: 'no-store'`, `redirect: 'error'`, `X-Requested-With: MRSoftware`, and `AbortSignal.timeout(15_000)`.
- A refused renewal preserves the original response and existing `sign_in_required` handling; no timer or login redirect is added.
- Keep UI checks green with `npm run test:browser`.
- Do not commit, push, merge or deploy without an explicit request. Report implementation, tests, merge, deployment and runtime verification separately.

---

### Task 1: Share one renewal across JSON and media requests

**Files:**
- Modify: `cms/room-browser/room-editor.js:126-180`
- Test: `tests/room-cms-browser.test.mjs:11,67-107`

**Interfaces:**
- Consumes: existing `roomCmsRequest(operation, body, fetcher = fetch, options = {})` and `roomMediaRequest(body, fetcher = fetch)`.
- Produces: private `renewRoomSession(fetcher = fetch): Promise<boolean>` and `roomSessionFetch(path, init, fetcher = fetch): Promise<Response>`; public request signatures remain unchanged.

- [ ] **Step 1: Import the public request functions and write failing request-level tests**

Extend the import in `tests/room-cms-browser.test.mjs` with `roomCmsRequest` and `roomMediaRequest`. Add tests that use only those public functions:

```js
test('the Room editor renews an expired session and repeats the same draft once', async () => {
  const body = { context: { catalogueVersion }, document: 'page-room-home', blocks: [] };
  const saved = { version: '11111111-1111-4111-8111-111111111111', draft: null };
  const calls = [];
  const result = await roomCmsRequest('room-modules-draft', body, async (path, init) => {
    calls.push({ path, init });
    if (path === '/auth/room-cms/refresh') return new Response(null, { status: 204 });
    return calls.filter(call => call.path.endsWith('/room-modules-draft')).length === 1
      ? Response.json({ error: { code: 'sign_in_required' } }, { status: 401 })
      : Response.json(saved);
  });
  assert.deepEqual(result, saved);
  assert.deepEqual(calls.map(call => call.path), [
    '/api/cms/room/room-modules-draft', '/auth/room-cms/refresh', '/api/cms/room/room-modules-draft',
  ]);
  assert.equal(calls[0].init.body, JSON.stringify(body));
  assert.equal(calls[2].init.body, calls[0].init.body);
  assert.equal(calls[1].init.method, 'POST');
  assert.equal(calls[1].init.credentials, 'same-origin');
  assert.equal(calls[1].init.cache, 'no-store');
  assert.equal(calls[1].init.redirect, 'error');
  assert.equal(calls[1].init.headers['X-Requested-With'], 'MRSoftware');
});
```

Add a table-driven rejection test for refresh statuses 200, 401, 403 and 503 plus a `TypeError` network failure. Each case must reject with `sign_in_required`, make exactly one operation request and one refresh request, and never replay the operation. Add a persistent-401 test expecting two operation responses and exactly one refresh. Add two concurrent `roomCmsRequest` calls whose operation responses are initially 401 and whose refresh response is gated until both operations have started; expect one refresh and one successful replay per operation. Add an equivalent `roomMediaRequest` test whose first response is 401, refresh is 204, and replay returns a `Blob`.

Update the existing transient-read test's 401 case separately from 403/409: the 401 case now makes one `open` request and one refresh request, while 403 and 409 still make one request and no refresh.

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```sh
node --test tests/room-cms-browser.test.mjs
```

Expected: the new renewal tests fail because the operation is not replayed and `/auth/room-cms/refresh` is never called; existing unrelated tests continue to pass.

- [ ] **Step 3: Implement the minimal private helpers and route both request types through them**

Insert this implementation before `roomMediaRequest`:

```js
let roomSessionRenewal;

function renewRoomSession(fetcher = fetch) {
  roomSessionRenewal ??= (async () => {
    const renew = async () => {
      const response = await fetcher('/auth/room-cms/refresh', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: { 'X-Requested-With': 'MRSoftware' }, signal: AbortSignal.timeout(15_000),
      });
      return response.status === 204;
    };
    try {
      return await (globalThis.navigator?.locks
        ? globalThis.navigator.locks.request('the-room-cms-session', renew)
        : renew());
    } catch { return false; }
    finally { roomSessionRenewal = undefined; }
  })();
  return roomSessionRenewal;
}

async function roomSessionFetch(path, init, fetcher = fetch) {
  const request = () => fetcher(path, { credentials: 'same-origin', ...init });
  const response = await request();
  if (response.status !== 401 || !await renewRoomSession(fetcher)) return response;
  return request();
}
```

In `roomMediaRequest`, replace `fetcher(...)` with `roomSessionFetch(..., fetcher)`. In `roomCmsRequest`'s `send`, replace only its main `fetcher(...)` with `roomSessionFetch(..., fetcher)`; keep the existing transient `open` retry, timeout translation and JSON error mapping unchanged.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run:

```sh
node --test tests/room-cms-browser.test.mjs
```

Expected: all tests pass, including one shared renewal and exactly one replay per operation.

- [ ] **Step 5: Review the task diff without committing**

Run `git diff --check` and inspect only `cms/room-browser/room-editor.js` and `tests/room-cms-browser.test.mjs`. Confirm no request recursion, no timer-based renewal and no changed public function signature.

### Task 2: Prove that module editing survives expiry and refusal

**Files:**
- Modify: `tests/ux/room-modules.pw.mjs` (append tests)
- Test: `tests/ux/room-modules.pw.mjs`

**Interfaces:**
- Consumes: existing `serve()`, `catalogueVersion`, `fixtureField`, and the module editor's `call` path through `roomCmsRequest`.
- Produces: browser evidence that both successful and refused renewal preserve module text and release the busy state.

- [ ] **Step 1: Write the failing successful-renewal journey**

Append a Playwright test with a state initialized as `{ version: null, draft: null, publishedRevision: null, canRollback: false }`. Route `open`, `room-modules-read`, and `room-modules-draft`; count draft calls and return 401 with `sign_in_required` only for the first draft. Route `**/auth/room-cms/refresh` to 204 and count it. Add a text section, fill Danish and English headings and bodies, save, then assert:

```js
await expect(cms.getByRole('status')).toContainText('Modulkladden er gemt. Butikken er uændret.');
await expect(cms.getByLabel('Overskrift · Dansk', { exact: true })).toHaveValue('En enkel morgen');
expect(draftCalls).toBe(2);
expect(refreshCalls).toBe(1);
expect(state.draft.blocks[0].da.heading).toBe('En enkel morgen');
```

- [ ] **Step 2: Write the failing refused-renewal journey**

Use the same setup, but have every draft initially return 401 and refresh return 403. After saving, assert the original Danish heading remains, the status says `Ændringen kunne ikke gennemføres. Din kladde står stadig på skærmen.`, and `Gem modulkladde` is enabled. Then allow draft success and refresh 204, click save again, and assert success, unchanged text, and no extra refresh on the refused first attempt beyond the single expected call.

- [ ] **Step 3: Run the focused journeys and verify RED**

Run:

```sh
npx playwright test tests/ux/room-modules.pw.mjs -g 'session|udløbet|fornyelse'
```

Expected: the new tests fail because no refresh request occurs and the save remains unsuccessful after the first 401.

- [ ] **Step 4: Confirm GREEN using Task 1's implementation**

Run the same command again. Expected: both new tests and both desktop/phone projects pass; no application-code change is needed in this task.

- [ ] **Step 5: Review the journey evidence**

Verify that the tests inspect the actual clicked save entry point, count both operation and refresh calls, and check text after the response. Do not substitute a direct helper call for the browser journey.

### Task 3: Verify the complete affected browser suite and prepare the release evidence

**Files:**
- Verify: `cms/room-browser/room-editor.js`
- Verify: `tests/room-cms-browser.test.mjs`
- Verify: `tests/ux/room-modules.pw.mjs`
- Reference: `README.md:101-132`

**Interfaces:**
- Consumes: the completed Tasks 1 and 2 under Node 22.
- Produces: exact test results and a clean, reviewable diff; no deployment is implied.

- [ ] **Step 1: Select Node 22 and run the focused checks**

Use the installed Node 22.23.5 runtime if available. Run:

```sh
node --version
node --test tests/room-cms-browser.test.mjs
npx playwright test tests/ux/room-modules.pw.mjs
```

Expected: Node reports a 22.x version, the Node suite exits 0, and all Room module journeys pass on desktop and phone. If Node 22.23.5 is unavailable, record that limitation instead of claiming CI parity.

- [ ] **Step 2: Run the full applicable browser suite**

Run:

```sh
npm run test:browser
```

Expected: exit 0 with all browser tests passing. Keep any failure output and diagnose only failures relevant to this change before rerunning.

- [ ] **Step 3: Check the final diff and record release status**

Run:

```sh
git diff --check
git status --short
git diff --stat
```

Expected: no whitespace errors; only the design, plan, editor and two test files are changed. Report implemented and tested separately from merged, deployed and runtime-verified. Leave commit, PR, merge and the owner-approved Room CMS publish workflow for an explicit subsequent request.
