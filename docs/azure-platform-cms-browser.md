# Azure-only private Platform CMS browser origin

Reuses the existing Astro editor, Authy PKCE session and Platform API
adapter without running the commercial Worker or moving the public website.
The container serves only the editor, its own build assets, its Authy
callback and its three browser API operations; it does not serve the
legacy /live/ preview, a public homepage, a publish operation, or API
traffic for other products. It is disabled without the existing
PLATFORM_CMS_ENABLED and scoped binding configuration.

```sh
npm run build:commercial
node tools/package-azure-platform-cms.mjs .commercial-dist /tmp/platform-cms-browser-bundle
node --test tests/azure-platform-cms-origin.test.mjs tests/platform-cms.test.mjs
docker build -f Dockerfile.azure-platform-cms -t mrsoftware-platform-cms-browser .
```

Serve the immutable running image from Azure Container Apps. The ingress
must preserve the HTTPS host backoffice.mrsoftware.dk. A path-scoped
cutover admits only /backoffice/cms/platform/ (including its assets),
/auth/platform-cms/ and /api/cms/platform/. The existing website and
legacy Backoffice paths remain unchanged. Do not activate the scope until
the private Azure catalogue, matching Authy binding and Platform
gateway are verified; do not enable a Worker to bridge it.

Platform CMS scopes are the existing configuration documented in
[editorial-cms.md](./editorial-cms.md). Keep the canonical Authy callback
and api.mrsoftware.dk; no alternate issuer, user grant, account key or
copy of a draft is configured in this container. The isolated origin's
/health response proves only that the browser package starts. Acceptance
requires a normally signed-in browser saving and reopening one DA/EN
draft against the private Cosmos-backed API, plus anonymous/sibling
denial and unchanged public output.
