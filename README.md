# mrsoftware.dk

Search metadata, Lighthouse budgets and Google account setup are described in the
[search visibility guide](docs/operations/search-visibility.md).

The public demo/pricing app and private website backoffice have a
[local preview and guarded release guide](docs/operations/commercial-release.md).
People sign in to backoffice.mrsoftware.dk through Authy; see
[Signing in to backoffice with Authy](docs/operations/backoffice-authy-sign-in.md).
Run `npm run preview:commercial` for loopback demo, pricing, CMS and feature flag URLs.
Production release remains a separate approved action. The company sitemap
and robots file are described in
[docs/operations/sitemap.md](docs/operations/sitemap.md).

Company site for MR Software. Public pages are static HTML. A Cloudflare Worker
serves the sitemap, robots file and the signed-in development views.
The public demos and the sales workspace are a separate Worker.

## Pages

- `/` — English homepage. `/da/` — Danish homepage
- `/products/tradey/`, `/products/shippy/`, `/products/producey/`
- `/stories/`, `/stories/the-offer/`, `/stories/the-job/`, `/stories/the-shipment/`, `/stories/the-choices/`
- Workslip is shown only as a customer story, `/stories/the-job/`. Its old product, demo and pricing addresses redirect there with 301 (`website-entry.mjs`).
- `/roadmap/`, `/roadmap/report/`, and the standalone report `/roadmap/report/roadmap.html`
- `/products/roady/`
- `/cases/dansk-auto-logik/` — illustrative pilot, not a customer-verified result
- `/contact/`
- `/integrations/`
- `/status/`
- `/demo/` and the read-only views `/demo/tradey/`, `/demo/shippy/`, `/demo/roady/`
- `/demo/mobility/` and `/da/demo/mobility/` show the public traffic atlas. Run `npm run dev` for the local site and the same feed handlers used by the Worker.
- `/research/`
- `/foodtrader/`, `/privacy-policy/`, `/terms-of-service/`, `/data-deletion/`
- `/sikkerhed-og-dataprivatliv/` and `/sikkerhed-og-dataprivatliv/saadan-validerer-vi-os-selv/`
- `/sitemap.xml` and `/robots.txt`, served by the Worker from `data/links.json`
- `/demos/` and `/pricing/` redirect to the demo host
- `/404.html` — error page; the Worker uses it for missing public routes

The [locale route catalogue](data/locales/pages.json) maps each English page to
its Danish counterpart. Build-generated report downloads are listed on the
report page itself. The signed-in dashboard is not part of the public
page catalogue.

### Traffic atlas

The site fetches Danish road notices from Trafikinfo, historical traffic counts from Copenhagen's WFS, airline observations from adsb.lol and train GPS and vessel AIS observations from Fintraffic. A source ID opens the published observation. Supported airline callsigns also work outside the Danish overview when the provider has a recent fix. Shipment numbers need a carrier feed and a confirmed association with a vehicle.

Open `/da/demo/mobility/?area=gulf` for the Gulf of Finland. The ship layer joins civilian vessel metadata with positions reported in the past 15 minutes. A nine-digit MMSI opens the latest available fix, including an older timestamp when reception has lapsed. Vessel coordinates and times come from the AIS location record. The local cache shares positions for one minute and bulk vessel metadata for ten minutes. [Fintraffic AIS coverage and filtering](https://www.digitraffic.fi/en/marine-traffic/ais/)

Each local API instance shares its feed cache across visitors. Cache intervals are one minute for road notices, one day for counts, five minutes for aircraft and thirty seconds for trains. Provider observation times travel with the records. The anonymous flight API allows 500 requests per IP per day. The local process caps all aircraft requests and reserves capacity for the regional feed. Multiple production instances sharing an egress IP require a shared quota counter to enforce that same cap across instances. [adsb.lol API limits](https://www.adsb.lol/docs/open-data/api)

The geography layer uses the Natural Earth land rings shipped in Boney's `@mrsoftware/maps` 1.2.1. The vendored JSON is the UTF-8 serialization of the package's `land` export, retaining its latitude/longitude order. Leaflet 1.9.4 renders those rings, interactive observations and the street and terrain tiles. Its distribution and BSD license live in `assets/map-libs/leaflet/`. [Boney source](https://github.com/TBD-APS/boney/blob/89796e221a8f9fe50ce6b6296928110d332467a8/web/maps/src/land.ts) · [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)

## Folders

- `backoffice/` — local link editor. It is not part of the public upload.
- `dashboard/` — development views on dashboard.mrsoftware.dk, signed in through Authy.
- `commercial/` — public demos and the sales workspace. Releasing them is a separate action.
- `tools/` — build, test and release scripts.
- `tests/` — Node and Playwright checks.
- `docs/` — internal notes. `.assetsignore` keeps them off the public site.

## Homepage company and supply-chain story

The English source homepage introduces MR Software through three visual narratives.
`#supply-chain-story` follows an illustrative request, offer, order, transport and
field approval. `#foundation` shows how existing systems, Authy and the configured
MR Software suite fit together, while `#who` introduces Rasmus, Mahad, William and
the customer's decision-making role. The examples are not measured customer results;
product availability and integrations still follow the agreed setup.

- `index.html` owns the English copy, inline SVG scenes and all five story panels.
  Keep the existing `#foundation`, `#who` and `#who-heading` anchors intact.
- `css/supply-chain-story.css` contains the responsive diagrams, route controls,
  company map and team illustrations. It uses the existing fonts and whitelabel
  buttons and adds no external media requests.
- `js/supply-chain-story.js` progressively turns the route labels into buttons.
  It manages `aria-pressed`, visible panels and arrow, Home and End keys. Without
  JavaScript, all five panels remain visible and no inactive buttons are rendered.
- `data/locales/da-latest.json` supplies the Danish text. Generate `da/index.html`
  with `npm run build:locales`; do not edit the generated page manually.
- `tests/ux/supply-chain-story.pw.mjs` checks both languages, every step, keyboard
  operation, the no-JavaScript fallback, browser errors, missing resources and
  horizontal overflow at 375, 768, 1024 and 1440 pixels.

Run `npm test` or the focused test with
`npx playwright test tests/ux/supply-chain-story.pw.mjs` before opening a website
release pull request.

## Homepage map media

The hero film and the interactive shipment map share the Control Tower palette.
After changing `tools/world-map-film/main.js`, run `npm run film:world-map` to
render the looping film and its wide and compact posters. The command updates
the hashed media references; run `npm run build:locales` afterwards for Danish.
After changing the interactive map data, projection or generated land styling,
run `node tools/build-world-map.mjs && npm run build:locales`. Do not edit the
generated land SVG, homepage map section or Danish homepage manually.

## Local development

Use Node.js 22 (CI pins 22.23.5) and an installed Google Chrome for the
Playwright checks. Set `UX_CHROME` to the browser's executable if it is not
installed in the default location.

```sh
npm ci
npm test
npm run dev
```

`npm test` builds the commercial app and the roadmap report, then runs the Node
tests and the browser tests. `npm run dev` builds the report and locales,
then starts the development Worker at `http://localhost:7100/`. Use that URL
for the company site; `/da/` verifies the Danish pages. The private dashboard
still requires its own hostname and authorized setup.

ElevenLabs webhooks use the shared Boney module at
`/api/webhooks/elevenlabs`. The receiver accepts events only with its private D1
inbox, signing secret and exact module version configured. See
[activation and storage](docs/elevenlabs-webhooks.md).

## Deployment

[Website editorial CMS activation](docs/editorial-cms.md)

The site runs on the existing Cloudflare Worker `mrsoftware`. Production releases
follow **pull request → Rasmus merges → Deploy owner-merged website Action**.
Do not deploy from local Wrangler. The Action checks GitHub's merged-PR evidence
against the exact current `main` SHA and Rasmus's immutable account ID; direct
pushes, another merger, missing evidence and stale revisions are refused.

Native stacked PRs retain each PR's intermediate base branch after an atomic
merge. The release guard also accepts the top of a complete, closed stack that
GitHub records as targeting `main`. It verifies every member's repository,
Rasmus's merger ID, ordered branch membership and merge-commit ancestry. Missing
or inconsistent stack evidence is refused. See [GitHub's stack API](https://docs.github.com/en/rest/pulls/stacks).

The Shared Backoffice release (`release-commercial-shared.yml`) admits stacks
through the pinned Boney Delivery gate in `tools/release/boney`.
`tests/commercial-release-admission.test.mjs` builds that pin and replays the
GitHub evidence of stack #290. The complete stack Rasmus merged passes. A
changed merger, repository, target branch, member order or commit ancestry is
refused. The Boney Delivery admission workflow runs the replay when the pin, the
profile or the replay changes. Unlike the website guard, Boney also admits the
merged lower part of a stack whose upper PRs are still open. Until the
`COMMERCIAL_SHARED_RELEASE_ENABLED` variable is `true`, the shared workflow runs
no job and `deploy-commercial.yml` releases the Backoffice. With
`COMMERCIAL_SHARED_RELEASE_REHEARSAL` set to `true`, it only admits and builds.

Before merging the first release PR, configure the `mrsoftware-production`
environment to allow only the `main` branch, and apply the reviewed main-branch
protections. Put `CLOUDFLARE_API_TOKEN` and the numbered private snapshot parts
`MR_SOFTWARE_DASHBOARD_SNAPSHOT_1` through `_4` in that environment's secrets
(unused trailing parts stay absent); put `CLOUDFLARE_ACCOUNT_ID` and
`MR_SOFTWARE_DASHBOARD_SHA256` in its variables. Use a minimum-permission
account-owned Cloudflare token. Remove same-name repository/organization
production secrets: GitHub otherwise permits inheritance when an environment
secret is missing. Restrict personal Cloudflare deployment rights separately;
repository code cannot prevent an independently authorized API deployment.

The snapshot is gzip-compressed base64 of `{data, graphs}`, split into up to four
45,000-character secrets, with an 8 MiB decompressed limit. Prepare the already-reviewed
private source outside this repository:

```sh
node tools/dashboard-snapshot.mjs pack /private/reviewed-snapshot /private/new-snapshot-archive
```

The command creates a new private directory and prints only its SHA-256 and part
count. Store each `part-N` file as the corresponding snapshot environment secret
and the `sha256` file's digest as the snapshot variable.
Never commit the archive or attach it to a PR. The Action checks the digest,
builds the snapshot in private runner storage and deletes private inputs/build
output afterwards. Missing or invalid private inputs stop the release before any Cloudflare upload.

A missing-input error names the required secret/variable in
`mrsoftware-production`; it does not mean the source tests failed. Restore only
the already-reviewed snapshot parts and their approved digest using the setup
above. Unused trailing parts are optional. Noncontiguous/oversized parts or a
malformed digest get a configuration error without logging their values; corrupt
archive content still gets a generic private-input error. Do not substitute
synthetic data or skip snapshot verification to unblock a production release.

Synthetic tests run before production credentials are introduced. The release
records the prior deployment/version before uploading with `--keep-vars`, then
deploys only the exact uploaded version. Routes, custom domains and existing
variables remain in place. The artifact contains only a safe release receipt
(commit, PR, Action URL, deployment/version IDs and smoke statuses), never the
private dashboard or bundle. If Cloudflare says the uploaded version cannot
be found yet (code 100146), the same version is deployed again a few times,
because that response means traffic did not move. Any other uncertain result
is not retried and is not rolled back. Inspect the provider before trying
again. A rollback to the recorded prior version requires Rasmus's separate
approval.

### Reusing the PR test run

A merged PR has already run `npm test` in `tests.yml`. When the code on `main`
is exactly the code that PR run tested, `main` does not run the same tests again.
The release then goes from merge to live in about two minutes instead of about
thirteen, and uses far fewer GitHub Actions minutes.

1. After `npm test` passes on a PR, `tests.yml` uploads a small artifact named
   `mrsoftware-tested-tree-<tree>`. `<tree>` is the Git tree hash of the code the
   run tested. A failed or cancelled test run uploads nothing.
2. On `main`, `tools/release/pr-test-reuse.mjs` looks for that artifact under
   `main`'s own tree. It reuses the run only when all of these hold:
   - the run is a `pull_request` run of `tests.yml` from this repository;
   - the run finished, and every job in its latest attempt passed;
   - the PR head commit has exactly `main`'s tree, so the code and workflow that
     ran are the ones that landed;
   - it is the newest `tests.yml` run for that PR head.
3. When the run is reused, the `validate` job in the deploy workflow skips
   `npm ci` and `npm test`. It still checks first that Rasmus merged the exact
   current `main`. The `tests.yml` run on `main` also skips its tests and passes,
   so the shared commercial release still sees green `main` CI.

Anything not proven runs the full tests as before. This includes a PR branch that
was behind `main` when it merged, an expired artifact (kept 14 days) and any
GitHub API error. The deploy job still builds the
reports and translations for every release. The step summary of each `main` run
says whether the tests ran or which PR run was reused.

### The newest `main` push wins

A push to `main` cancels the `tests.yml` run that is still testing an older
`main` commit. The newer commit contains the older one, and the shared
commercial release refuses a revision that is no longer `main`, so the older run
could not lead to a release. A re-run keeps its own group, so a new push never
cancels it. On a PR, a new push cancels the older first attempt as before.

The shared release waits up to 45 minutes for the `tests.yml` run of its
commit: the tests' 35-minute limit plus 10 minutes in the queue. Change both numbers
together; `tests/shared-commercial-delivery.test.mjs` fails when the release
would give up before the tests can finish.

### App release versions

The website's production workflow computes an app version from Boney's pinned
`release-version` script before building or uploading. The first is `1.0.0`.
`[Feature]` and `[Improvement]` squash subjects increase the minor version;
other subjects increase the patch; `BREAKING:` increases the major version.
Redeploying the exact tagged commit keeps its existing version.

The uploaded Worker carries `APP_VERSION` and `APP_REVISION`. The public
`https://mrsoftware.dk/api/version` answers `{ "version": "1.0.0", "revision": "<full commit SHA>" }`
without sign-in or caching. Private and commercial hosts retain their existing
routing. The post-deploy smoke checks both fields, along with the homepage and
private-data boundary, before reporting success.

Only then does a separate job with `contents: write` create `vX.Y.Z` on the
deployed commit and a GitHub Release with grouped change notes. The deploy job
has no GitHub write permission. A failed live check creates neither. If publishing
fails after a verified deploy, rerun the failed publishing job before the next
deploy; the operation is idempotent and refuses a tag on a different commit.
The pinned Boney source, its SHA-256 inventory and its upstream regressions live
under `tools/release-version/boney/`; upgrades replace that complete snapshot.

### Public incident updates

`/status/#known-issues` and `/da/status/#known-issues` show customer-facing
incident updates. Keep drafts in the private incident workflow. After separate
approval to publish, place the reviewed entry in
`tools/.status-incidents/approved.json` with `audience` set to `public` and
`approval` set to `approved`. Use an allowlisted `product` from
`js/status-incidents-data.js`, a confirmed `status` (`investigating`, `fixing` or
`resolved`), an `updatedAt` UTC timestamp (`YYYY-MM-DDTHH:mm:ssZ`), and a short
`impact` object with `da` and `en` text. An optional `workaround` requires
`verified: true` and a `text` object with both translations.

Review both translations for accurate customer impact, the confirmed status and
any verified workaround. Keep URLs, customer names, personal data, internal
hosts, code and issue references, raw logs, stack traces and security details
out of the reviewed copy. When a fix is confirmed, keep the entry, set its
status to `resolved`, update the timestamp and describe the restored behavior.
Remove any workaround that is no longer applicable.

`npm run build:locales` validates the list and creates the static public
projection at `data/public-incidents.json`. Review both pages locally and use
the normal owner-merged website release for each publication. The browser
loads the generated static list. Test examples stay under `tests/`.

### Daily release overview

`/status/#versions` and `/da/status/#versions` show the most recently published
stable release of the website and of each product sold on it (`PUBLIC_APPS` in
`app-versions.mjs`). Internal and customer repositories never reach the page.
The page runs no reachability probe: a green light from the static
`/ping.json` only proved that the CDN answered, so the page says instead that
the website is up when the page loads, and lists confirmed customer issues.

The daily **Opdater versionsoversigten** automation discovers repositories in
the connected TBD-APS organization, reads their releases and updates
`app-versions.json` on the `app-version-snapshot` branch. The automation's snapshot
contains repository identifiers, a check time and release statuses with a
version and publication time where available. `#release-history` shows stable
release dates and public-facing change summaries in Danish and English. The
automation carries forward checked summaries and uses plain text for new
summaries. The Worker validates the compact history and version data served
at `/api/app-versions`. The website's current production version comes from
`/api/version`, independently of the daily snapshot.

The public snapshot omits private repository links, original release
descriptions, commit hashes and internal implementation details. Updates on its
data branch do not deploy the site or bump its version.

An empty successful release lookup shows **No version released**. A failed
lookup preserves any last known release and identifies the unavailable source.
The page shows the last update and flags a snapshot older than 36 hours. If the
schedule stops, inspect the automation and verify it has GitHub read access for
the TBD-APS source repositories and write access to the snapshot file before
resuming it.

## Development overview on dashboard.mrsoftware.dk

The dashboard runs as its own small container in Azure, behind an Authy
sign-in ([how it works](docs/operations/backoffice-authy-sign-in.md#the-development-dashboard)).
Its page (`dashboard/home.html`) places the first-party development overview in
an iframe. The view addresses are `?development=tasks`, `?development=delivery`,
`?development=mr-saasy`, `?development=tradey` and `?development=errors`.
Browser Back and reload preserve the selected view. The company homepage is not
part of this container.

The frame and its scripts use `/_development/` on the dashboard hostname. The
container checks every request on that hostname: the Authy token's signature,
issuer, audience (the dashboard's own Authy client) and expiry, and asks Authy
whether the sign-in is still active. No ChatGPT sign-in is required. Any other
hostname gets 404, except the open `/health`, which says only that the app runs
and which revision it is. Private responses use no-store.

Task data and graph snapshots must stay outside this public repository, its
images and its CI artifacts. The container reads one private file,
`snapshot.json`, with its own Azure identity and checks it before it shows
anything. Nothing here produces the numbers: a person reviews a directory with
`data.json` and `graphs.json`, and optionally `errors.json` and `delivery.json`,
and packs it into that one file outside the repository:

```bash
node tools/dashboard-snapshot.mjs bundle /private/reviewed-snapshot /private/snapshot.json
```

Upload it to the private container `website-dashboard-snapshot` as described in
Platformy's `infra/website-dashboard/README.md`. A new file shows within a
minute and needs no release. Without a file, or with one that fails the checks,
the views say so and show no numbers.

`.github/workflows/azure-dashboard-image.yml` builds and checks
`Dockerfile.azure-dashboard` and keeps the image from `main` for three days. It
does not publish anything.

The Worker that served this hostname from Cloudflare is gone, but its code path
is still in the repository: with `DASHBOARD_SNAPSHOT_DIR` set to the reviewed
directory, Wrangler's build command prepares an ignored
`.local/private-dashboard.json` and bundles it into the Worker. `dashboard/`
contains rendering code and is excluded from static assets.

Run `npm ci` and `npm test` before pushing. The browser tests cover desktop and
phone navigation, deep links, tap sizes, layout, the public homepage and the
sign-in behavior. Tests render the real child application with synthetic Authy
sign-ins on loopback. CI uses synthetic task/graph data; setting
`DASHBOARD_SNAPSHOT_DIR` runs browser tests against the reviewed private snapshot.
Worker tests reject forged, expired, revoked and incorrectly scoped tokens,
Cloudflare Access assertions and public hosts.
The report is `.browser-tests/report/index.html` and is also retained in CI.

### Error overview snapshot

The dashboard reads optional `errors.json` from the same reviewed private
directory. Keep it outside the repository.
Without it both cards show **Ikke verificeret**. The dashboard serves the validated
counts and dimensions to its existing Authy readers. Production
preparation rejects `kind: "synthetic"`. The dashboard reads from the private
snapshot and works independently of Linear, Azure Monitor and SaaSy availability.

The input has `version: 1`, `kind: "reviewed"` and optional independent `linear`
and `azure` objects. Each object has `state: "verified"`, `"denied"`, `"missing"`
or `"incomplete"`, with `capturedAt` in UTC ISO 8601. A verified empty array is
meaningful only with the verified scope described below.

- **Linear** uses `scope: "workslip-workspace"` and `issues`, an array of
  `{id, state, confirmed}`. Issue `state` is `open`, `closed` or `duplicate` and
  `confirmed` is the review result. The producer must verify the complete
  scope and classification. The dashboard counts each confirmed open issue ID
  once, excludes closed and duplicate IDs and makes a Linear link from the ID
  alone. The count expires after 24 hours.
- **Azure** uses `policy: "platformy-37+boney-313"`, the verified `apps`
  from `the-room` and `workslip`, `coveredFrom` in UTC ISO 8601, and `signals`,
  an array of `{fingerprint, app, severity, firstSeenAt}`. Severity is `warning`,
  `error` or `critical`. The producer must verify continuous production coverage
  from `coveredFrom` to `capturedAt` for every listed app and severity, including
  enough history to determine when each fingerprint first appeared in the covered
  apps. Use an opaque SHA-256 fingerprint derived from a stable normalized pattern
  code, shared across apps and severity levels. Each row is a curated pattern
  dimension with UTC `firstSeenAt`. The dashboard groups repeated fingerprints,
  uses the earliest first-seen time and measures each window to the snapshot
  timestamp. A window or app selection outside coverage stays unverified.
  The count expires after six hours.

Use [Platformy's central KQL view](https://github.com/TBD-APS/platformy/pull/37)
for pilot scope and severity filtering and
[Boney's production logging profile](https://github.com/TBD-APS/boney/pull/313)
for routine framework noise. The Platform view reports volume by app, revision
and level. A reviewed Azure export also needs correlated outcomes to exclude
successful retries, plus normalized fingerprints and first-seen times. Linear
label counts alone cannot establish reviewed classification. Keep issue titles,
names, logs, stack traces, request data, tokens and repository snapshots out of
this contract.

## Public product roadmap

The list at `/roadmap/` groups features by package and counts developed and
upcoming work for each one. The package ID in `tools/public-features.json` is the
product repository slug. Add a stable feature anchor and reviewed customer-facing
English copy under the corresponding package.

- Use `source.issue` to track a feature's workflow state in Linear.
- Use `source.path` and `source.stage` for a feature verified in its repository
  when there is no useful Linear issue. Cite implementation evidence for
  `developed` or a documented commitment for `planned`. Review the source on
  the default branch when adding or changing the entry.

The sync reads only each registered issue's identifier, archive flag and
workflow type. It displays completed work as **Developed**, started work as
**In development**, and backlog or unstarted work as **Planned**. Canceled,
duplicate and triage issues are omitted. Archiving alone does not retire a
feature: archived issues retain their workflow stage. Move completed work to
reviewed implementation sources when its issue is no longer maintained.
Repo-backed entries retain
their reviewed state. Counts reflect the reviewed public inventory. Developed
describes an implementation and availability depends on product setup.

Set the following in the website repository's GitHub Actions settings:

- `LINEAR_ROADMAP_TOKEN` is a read-only Linear API key for the relevant teams.
- `PUBLIC_ROADMAP_GH_TOKEN` is a dedicated GitHub automation credential with
  Contents and Pull requests write access to this repository only.
- `PUBLIC_ROADMAP_SYNC=true` enables hourly polling on `main`.
- `PUBLIC_ROADMAP_PROPOSALS=true` separately permits scheduled review PRs.
  Leave it unset until a hosted preview and its public diff have been reviewed.

Manually run **Sync public feature roadmap** from `main` for a preview. The
default run only checks and tests the proposed change. Select `propose` to
open a review PR. Preview runs publish a downloadable public HTML/patch artifact,
with no branch push or PR. A scheduled run opens a PR only when the separate
proposal flag is enabled and the page changed and passed tests, with one
proposal open at a time. The next poll picks up additional
changes after that proposal is resolved. If Linear returns incomplete or
invalid data, the sync leaves the last reviewed page in place. The normal
owner-merged website release publishes approved updates.

To preview the exact change locally, provide the Linear key through the
environment and run `node tools/sync-public-roadmap.mjs`. This reports whether
the page would change without writing a file. Use `--write` to prepare
`roadmap/index.html`, inspect its diff and run `npm test`.

The seven archived rows reconciled during the repository rename are recorded
with immutable source references in [the sync review](docs/qa/roadmap-sync-2026-12-03.md).

The [Authy customer-module contract](docs/customer-modules.md) controls optional
Backoffice newsletter delivery through the published Boney SDK. Backoffice sign-in,
drafts, consent records and public unsubscribe remain available independently.
Source adoption does not activate a production customer connection.
