# Website editorial CMS proof

The optional Worker adapter in `cms/editorial-home.mjs` renders two configured
entries on the English and Danish front pages. The hero changes the heading,
emphasis and secondary call to action. The Workslip case changes the heading,
caption and optional link. It uses the approved block read from the pinned
Boney contract and the existing HTML and CSS. Media needs an approved public
variant and a template slot before this adapter accepts it.

The published revision for each block is carried in its own response header.
The opt-in handler uses uncached HTML and omits static validators so an asset
ETag cannot hide a content change. Each Worker reads the authoritative published revision. When the store is
unavailable, or the revision is invalid, the Worker uses the bundled page
without CMS revision headers. It never revives older CMS content from memory
after a rollback or withdrawal. Keep the static baseline safe to serve on
its own; content requiring withdrawal must not be embedded in that baseline.

Run `node --test tests/editorial-home.test.mjs` after a normal dependency
installation. The test runs a bundled Worker with synthetic, process-local
identity and storage. It exercises the API and MCP business dispatchers,
localized preview, approval, exact-revision rendering, replay, rollback and
static fallback across two warmed readers and a cold reader during an outage,
then verifies the restored revision on both localized routes.

Production integration requires a transactional editorial store and a verified
identity mapping for this site's editor and publisher grants in the existing
backoffice. The current dashboard verifier returns an access decision and
cannot resolve those grants by itself. The existing Vite backoffice's local CTA
editor updates checked-in files. It needs the versioned API before it can manage
the runtime content. The synthetic entrypoint stays in the test directory. After integration, verify publication and rollback at the
public URLs using the serving revision and the approved release path.

`data/locales/pages.json` is the website route catalogue. This proof covers
the `index.html` entry in that catalogue. The other entries still use their
Git-managed pages, and the full editorial catalogue belongs to SAS-735.
