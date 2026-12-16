# Private Backoffice Azure shell candidate (SAS-848)

This is the first slice of replacing the **old Backoffice** runtime, separate from the new CMS editor. It is not a cutover, a release workflow, or an alternate public website. It does not configure or use a Cloudflare Worker.

The container serves exactly the existing Backoffice hostname, `backoffice.mrsoftware.dk`. It reuses the existing Astro Backoffice layout and Authy PKCE, host-only cookies, audience and issuer checks, live token introspection, and explicit person allowlist. It does not trust forwarded host/protocol headers. Only the shell and approved person's session response are available. Old module URLs do not silently return an empty workspace: signed-in users get a clear unavailable response (503), and anonymous clients cannot read the APIs. Authy configuration is required for private routes, and an unavailable identity check fails closed.

The Docker build includes no production identifiers, data bindings, snapshots, credentials or application services. It packages only the purpose-built pages and their shared layout assets. The two existing Backoffice environment variables are read at runtime: `AUTHY_CLIENT_ID` and `BACKOFFICE_PEOPLE`. Do not copy production values into tests, images, GitHub comments or build arguments. An unconfigured `/health` answers with mode `azure-backoffice-shell-only`: it proves that the process is serving, not that sign-in or a legacy module is ready.

## Local verification (synthetic identities only)

```sh
npm ci
node --test tests/azure-backoffice-origin.test.mjs tests/commercial-authy-session.test.mjs
npx playwright test --config playwright.azure-backoffice.config.mjs
docker build --file Dockerfile.azure-backoffice --tag mrsoftware-backoffice-shell:local .
```

The browser journeys run on desktop and phone and abort every off-origin request. No live token or production store is needed. A local HTTP smoke must set `Host: backoffice.mrsoftware.dk`; the app itself does not bind or change that DNS name.

## Cutover blocker

Keep old production routes and data in service until a verified Azure replacement covers existing users and modules. This slice deliberately has **no** connections for either legacy D1 store, CMS media, publishing/translation, newsletter, YouTube, SEO, feature flags, or CMS MCP. Their parity or an explicitly verified replacement is required; the shared commercial Worker also serves **demos.mrsoftware.dk**, so switching Backoffice must not remove the Worker service or move that other hostname as a side effect. Do not bind the production hostname or change traffic based on a shell-only health check.
