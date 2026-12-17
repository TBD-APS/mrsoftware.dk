# Azure-only private Platform CMS browser origin

Reuses the existing Astro editor, Authy PKCE session and Platform API
adapter without running the commercial Worker or moving the public website.
The container serves only the editor, its own build assets, its Authy
callback and its scoped browser API operations; it does not serve the
legacy /live/ preview, a public homepage, a publish operation, or API
traffic for other products. It is disabled without the existing
PLATFORM_CMS_ENABLED and scoped binding configuration.

```sh
npm run build:commercial
node tools/package-azure-platform-cms.mjs .commercial-dist /tmp/platform-cms-browser-bundle
node --test tests/azure-platform-cms-origin.test.mjs tests/platform-cms.test.mjs
docker build -f Dockerfile.azure-platform-cms -t mrsoftware-platform-cms-browser .
```

Serve the immutable image in the existing **internal** CMS Azure Container
Apps environment. The browser origin is `https://cms.mrsoftware.dk`;
it forwards only to the exact private CMS origin in that environment, set
as `PLATFORM_CMS_PRIVATE_BACKEND` after release readback. The absent or
wrong backend prevents an enabled editor from starting. The Azure origin
does not send credentials or drafts through the earlier public gateway.

The host belongs to the standalone browser app, not to the existing
Backoffice Worker. A proxied hostname may be attached to a dedicated
outbound-only ingress connector within the Azure app boundary. The manual
publisher can mirror the reviewed upstream proxy digest into the same private
image repository, so the app does not depend on Docker Hub at startup. Verify
HTTPS on the new hostname and use the exact
`https://cms.mrsoftware.dk/auth/platform-cms/callback` for the dedicated
Authy client only. Do not change the legacy Backoffice client, the root
domain, or any of their routes. Keep all other CMS scopes from
[editorial-cms.md](./editorial-cms.md). No alternate issuer, user grant,
account key or copy of a draft is configured in this container.
The isolated origin's
/health response proves only that the browser package starts. Acceptance
requires a normally signed-in browser saving and reopening one DA/EN
draft against the private Cosmos-backed API, plus anonymous/sibling
denial and unchanged public output.


## Check routing

PR and main CI validate the browser source and its shared runtime, build,
styles, and pinned package inputs without Azure credentials. The separate
publisher admits a successful image of the exact current main.
The runtime smoke checks image permissions as the default app user without a
read-only mount. It separately boots the real image entrypoint read-only and
checks the HTTP health response and the disabled editor’s private response on
loopback, without a network or Azure credentials.
The incumbent website and shared Backoffice workflows deliberately do not
publish on CMS-only or deployment-workflow-only changes. The regular
Tests workflow still validates every PR and main push; a workflow edit
alone is not a request to publish the existing site to the Worker.


## Optional automatic browser image publication

The existing manual owner dispatch is untouched and remains the recovery path.
The automatic path is off unless repository variable
`CMS_BROWSER_AUTOMATIC_ENABLED` is exactly `true`. Before enabling it, configure
the separate GitHub environment `cms-browser-image-automatic` for exactly
`main` (not tags), and provision reviewed OIDC federation for this environment
and its dedicated CMS publisher identity with only push/pull to
`platform/cms-browser` and the existing registry metadata read. Verify the
environment and role readback before setting the opt-in variable. Do not copy
credentials, remove protection from the existing manual environment, or add
permissions to operate Container Apps, DNS, Authy or Cosmos.

The automatic route requires the exact same-repository `main` push image and
a successful exact-main Tests run before Azure sign-in. It publishes only
the editor image; it does not mirror a proxy image, start an Azure revision,
change access settings or publish editorial content. Leave the existing pinned
proxy digest in place. To pause future automatic publishing, disable the opt-in
variable; inspect and cancel any in-progress automatic run separately. Deploying
the verified editor digest still uses the approved CMS host rollout.

## Optional copy suggestions in the private preview

With the modular 21-field catalogue active, the owner can select a language and
section, describe an edit, and see suggested text immediately in the private
preview. This changes neither the stored draft nor the public website.
Saving still uses the existing version-checked draft operation. The browser
and MCP work on the same Platform CMS document; this browser feature is not
a second draft store and does not send an Authy token to the model.

Off by default. Review the provider, data handling and cost before enabling
`MR_CMS_SUGGEST_ENABLED=true` on the Azure browser origin with the reviewed
`MR_CMS_CEREBRAS_MODEL` and a Key Vault-backed `MR_CMS_CEREBRAS_KEY`.
The feature sends the instruction and only the selected locale/section's
editable text to Cerebras, never other sections, published metadata, Authy
IDs, cookies, or storage credentials. It asks for bounded structured output
and validates the returned slot IDs and plain text before offering a preview.
It has no publish operation and does not log prompts or answers.

An open, visible preview refreshes the draft in the background. A confirmed
MCP edit appears in that same view on the next check; the browser never
replaces unsaved local edits with another client's draft.
