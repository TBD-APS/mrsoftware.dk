# Commercial preview and release

Tracking: [SAS-561](https://linear.app/workslip/issue/SAS-561/offer-public-qrpwa-demos-and-williams-sales-backoffice).

## Provider and compiled asset visibility

Both release helpers first wait for the exact uploaded version to become readable before their final owner/main authorization check. Only Cloudflare's explicit missing-version response is retried with GETs. After a confirmed deployment command they may re-read the preceding deployment while the listing catches up; an unrelated deployment, wrong version or traffic split fails immediately. Each provider visibility phase allows ten bounded waits totaling 209 seconds. Uploads are not repeated, and the commercial helper requests the traffic change once. The company helper retains its existing narrowly scoped handling of a definitive version-not-found rejection.

Commercial updates upload through pinned Wrangler, then make one official
`POST /accounts/{account_id}/workers/scripts/mrsoftware-commercial/deployments`
inside the approved release Action. The request routes exactly the uploaded UUID
at 100%, with the current main SHA in its deployment message. This avoids an
additional Wrangler 4.153.0 version lookup observed returning code 100146 after
the Action's native GET had already verified the same version. The response must
acknowledge a deployment UUID. Its separate provider GET must then confirm that
deployment ID, exactly the uploaded version and 100% traffic before live smoke
and a verified receipt. Do not require redundant traffic metadata in the POST
acknowledgement: a 200 response can already have committed the deployment. Any
POST timeout, rejection or missing UUID leaves an uncertain receipt and is never
retried automatically. Reconcile that receipt with provider/live reads before
considering another traffic write.
The company helper and explicit first-commercial-release path retain Wrangler.
No new local production entrypoint, route change or non-versioned setting is
introduced. This commercial app has no Durable Objects or container deployment.

Contract: [Cloudflare Create Worker Deployment](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/create/).

After the provider confirms the exact commercial version at 100%, its GET-only smoke may repeat the complete read probe if a public compiled `/_astro/*.css` or `/_astro/*.js` dependency returns 404. The wait schedule is bounded to 1, 3, 10, 15 and 30 seconds; a persistent missing dependency still fails with an uncertain receipt. Other statuses, wrong hosts, invalid catalogue data and private-access failures stop immediately. Pre-release readiness remains immediate. These smoke retries never repeat an upload or traffic change.

## Working local preview

Run `npm ci`, then `npm run preview:commercial`. Keep the process running while
reviewing. It builds the app, binds only to `127.0.0.1` on an available port and
prints working URLs for the demo directory, pricing, CMS and feature flags.
Every page says **Local preview · Synthetic examples**. The preview uses a
`.test` editor identity and an ephemeral D1 database for drafts. Ctrl+C stops
the preview and discards the drafts.

The company site's `/demos/`, `/demos/<product>/`, `/pricing/` and
`/pricing/<product>/` entrypoints are managed in `data/links.json`, edited through
`npm run links` (the local React `LinkEditor` copied into
`backoffice/linking-react.js`) and rendered by the static `@mr-software/linking`
helpers. Public pages do not load React.
Their Worker redirects target the deployed public hostname
`demos.mrsoftware.dk`. Use the printed loopback URLs for local review.
Only an allowed product and matching package survive a pricing redirect. These
redirects never run on the development dashboard host.

## Hosting and packaging

| Purpose | Worker / hostname | Assets and storage |
| --- | --- | --- |
| Company and private development dashboard | Existing `mrsoftware` / existing hosts | Existing root public files and approved private dashboard snapshot |
| Public demos and prices | `mrsoftware-commercial` / `demos.mrsoftware.dk` | Only compiled `.commercial-dist`; visitor-local synthetic progress |
| Website backoffice | Same Worker / `backoffice.mrsoftware.dk` | Authy sign-in, editorial D1, newsletter, YouTube and SEO |

Preserve the existing singular **demo.mrsoftware.dk**, which points to
`custom-domains.chatgpt.site`. All new canonical/QR/PWA links, routes and smoke
use plural **demos.mrsoftware.dk**. The private root reaches `/backoffice/` only
after signature/identity/allowlist checks. That page opens the CMS. The private
API admits editorial and content tools, and retired sales links return to CMS.
Private responses, including redirects and denials, are `private, no-store`.
Public and unknown hosts cannot serve private HTML or private entry dependencies.

`wrangler.commercial.jsonc` is a fail-closed template: an all-zero database id,
empty identity settings, only the dedicated Worker, `run_worker_first: true`,
workers.dev and preview URLs disabled. Release creates a temporary mode-0600
config from deployment-owned settings and removes it in `finally`. There is no
`.dev.vars` production bypass. Company asset exclusions cover commercial source,
builds, scratch work, internal docs, tests and configs. Packaging tests capture
the exact Wrangler 4.153.0 upload manifest using its internal helper from an
ephemeral bundle copy. This narrow adapter fails on SDK upgrades and must be
reviewed; it neither changes the installed bundle nor invokes production APIs.

## Known readiness gap — 19 November 2026

This is the discovery record from before the first release. Read-only discovery
found account `9dd0c66615faab3122f01b14ebe3bbdd`, active zone
`e5d39e744a77fb4c6df798124e57047c` and existing Worker `mrsoftware`.
`mrsoftware-commercial` did not exist yet. No Access application matched the private
hostname, no dedicated sales D1 existed, and the plural public hostname had no
DNS record. Do not borrow unrelated databases or the dashboard Access audience.
Nothing was provisioned, migrated or deployed during that implementation.

## Current commercial release

The Worker `mrsoftware-commercial` is live on `demos.mrsoftware.dk` and
`backoffice.mrsoftware.dk`. Later releases use `release_mode=update`. `initial`
stops when the Worker already exists. The verified update receipt is
https://github.com/TBD-APS/mrsoftware-website/actions/runs/44701286696
on main `c9be000b2de8ba5d5747c59d7e65dd608db0d6c6`, version
`cb813e06-8be9-4095-9625-9dac079fd41e`. A company-site deploy does not publish
this Worker. An uncertain receipt means the traffic write may already have
happened. Read the receipt and the provider before another traffic write.

Production merge, provisioning, migration, Access changes and deployment remain
separate release actions requiring Rasmus's approval. Implementation/PR approval
does not authorize them.

## Approved release order

1. After approval, provision a dedicated **mrsoftware-sales** D1 and apply the
   reviewed `commercial/migrations/0001_sales.sql`, then `0002_website_checks.sql`.
   For the content workspace, then apply the reviewed `0003_youtube.sql` and
   `0004_newsletter.sql`, after confirming which schema objects already exist.
   All three follow-on migrations are additive; never rerun an already applied
   migration or apply it to any other D1. Do not copy sample sales data. The
   release preflight stops until every required table exists.
   Before an update that uses retry-safe quote saves, apply the separately approved
   additive 0006_quote_receipts.sql once to the existing dedicated sales D1.
   Existing quotes and events are unchanged. A Worker rollback can leave the table in place.
   Reload any old open quote forms after rollout so they include the new request ID.
   Register backoffice in Authy with the callback
   `https://backoffice.mrsoftware.dk/auth/callback` and grant the approved people
   access there. See [Signing in to backoffice with Authy](backoffice-authy-sign-in.md).
   The public `wp@mrsoftware.dk` contact is not William's login. Inspect
   account-wide Worker Access as well. If it protects new Workers, create a
   separate hostname-only public application for `demos.mrsoftware.dk`, attaching
   a reusable bypass/everyone policy there. Do not bypass the entire shared Worker
   or change the account-wide protection for other applications.
2. Configure main-only GitHub environment `mrsoftware-commercial-production`,
   reviewed by Rasmus. Environment secrets: `CLOUDFLARE_API_TOKEN` and
   `COMMERCIAL_BACKOFFICE_PEOPLE` (1–50 unique, comma-separated
   `<Entra object ID>=<work email>`). Variables: `CLOUDFLARE_ACCOUNT_ID`,
   `COMMERCIAL_D1_DATABASE_ID`, `COMMERCIAL_AUTHY_CLIENT_ID`. Use the approved
   Worker/domain release permissions plus D1 read permissions for preflight. Remove inherited production secrets rather than silently falling
   back to them. Keep login lists out of static assets and committed examples.
3. Rasmus merges the reviewed stack and starts a fresh **Release owner-merged
   commercial app** dispatch on exact current `main`, choosing `update` for an
   existing Worker and `initial` for the first release. Both jobs require the
   original attempt. After an uncertain outcome, reconcile the receipt before
   starting another dispatch. The existing `verifyRelease()` checks the exact
   PR/main SHA and Rasmus's immutable merger id. Preflight only reads dedicated
   D1/schema, Authy's published discovery and fresh Worker collision evidence. An
   existing Worker stops initial mode; inspect it before selecting `update`.
4. Verify the commercial receipt: exact uploaded version at 100% traffic and
   successful GET-only smoke of public catalogue, compiled pages/dependencies,
   PWA metadata and unauthenticated private denial. Smoke never submits an enquiry
   or creates customers, opportunities or quotes. It also checks that the
   channel pages and backoffice APIs remain private. An authorized operator can
   then open the YouTube and Newsletter sections; do not create test subscribers
   or publish/send live content as part of release smoke.
5. Run/re-run **Deploy owner-merged website** only after commercial readiness.
   Its automatic owner-main path checks readiness **before snapshot unpack**;
   the website helper checks again **before upload**. Unavailable/malformed/
   off-host/missing-assets/private-exposure results stop it. All existing
   owner/exact-main/private-snapshot/immutable-version/rollback guards remain.

The initial automatic website run can fail readiness after the merge; this
leaves its live version untouched. Use these reviewed Actions as release
entrypoints, not a direct local deploy command.

For an approved user change, grant or remove the person's backoffice access in
Authy and update the protected `COMMERCIAL_BACKOFFICE_PEOPLE` setting, then run the
guarded commercial `update` release. Removing access in Authy stops the person's
sign-in at once; the Worker also checks its own explicit list on every private
request, so a person must be in both places. Keep existing people during an
addition and verify both signed identities, including their separate audit
attribution, after release.

## Lead finder and website check secrets

These are Worker secrets, set by Rasmus with `wrangler secret put` on
`mrsoftware-commercial`. They survive releases because the release replaces only
Worker vars. Until they exist, the routes that need them answer 503 with a plain
"not connected yet" message and spend nothing.

- `CVR_ENDPOINT`, `CVR_USERNAME` and `CVR_PASSWORD`: the company register for
  Find leads. The endpoint must start with `https://`.
- `FIRECRAWL_API_KEY`: from Key Vault `kv-mrsoftwarev2-live`, secret
  `firecrawl-api-key`.
- `FIRECRAWL_MONTHLY_CREDITS`: a whole number above 0 that caps the website
  check's Firecrawl credits per calendar month (UTC). Keep it below the Firecrawl
  plan's credits, and keep auto-recharge off in the Firecrawl account.

## Content channel activation

The YouTube backoffice prepares drafts, hands upload to YouTube Studio, and
can verify metadata for an existing watch link. It does not receive OAuth
secrets, upload media, or publish automatically. A later direct-upload
release needs a separately approved Google channel connection and an
authorized hosted Boney integration; do not put Google credentials in D1.

Newsletter drafting and private preview do not require a mail account. Leave
provider sending disabled until a sender and its verified domain, the opt-in
process and the publication owner are approved. No CRM contact becomes a
newsletter subscriber automatically. Testing a release does not authorize
a real send.

## Initial release and uncertainty

Wrangler 4.153.0 cannot upload a version of a nonexistent Worker. Initial mode
therefore performs one guarded initial `deploy` of **mrsoftware-commercial**,
checks the exact version against provider evidence, and records
`rollback: unavailable-initial-release`, with no previous commercial version.
Never borrow the website's rollback version. An update verifies the existing
Worker's dedicated database/hosts, records its prior deployment/versions,
uploads, rechecks owner/current-main eligibility and deploys only that version.
Automatic resource provisioning is disabled in both modes.

The helper attempts each production write once. A failed or unconfirmed action
records `uncertain`; there is no automatic retry or rollback. Inspect its safe
receipt and provider state before any further action, then approve the concrete
recovery. Receipts exclude credentials, login lists and private sales/dashboard
content. A newer main SHA needs a newly eligible release.

## Verification

`npm test` builds once, runs Node/domain/real-D1/packaging/release tests, the
upstream link editor, the company/dashboard browser tests and the integrated
public/private commercial browser tests once each. Pinned CI actions retain company and
commercial reports. Conflicting inherited color settings are normalized before
browser subprocesses. See the [visual QA report](../qa/commercial-sales-2026-11-19/README.md)
for selected highlighted desktop/phone views and database-checked amounts/counts.
The production readiness gate also fetches the exact same-origin
`/.webmcp/bridge.js` module that Cloudflare's enabled WebMCP feature injects at
the edge. Other unexpected dependencies remain rejected. A private redirect must
go to backoffice's own `/auth/sign-in` (or, until it is deleted, the old Access
login); relative and absolute returns must resolve to the private origin. See [Cloudflare's WebMCP delivery documentation](https://blog.cloudflare.com/webmcp/)
and [Worker Access precedence](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#understand-access-hierarchy).
Physical iPhone/Android installation, Safari, native print destinations and a
physical camera remain unverified.

### Updates before YouTube media activation

The protected release defaults to `media_mode=base-only`. It updates the
existing commercial application before YouTube media is activated without
loading its Key Vault credential or calling the image and video APIs.
Preflight refuses the update if the serving Worker already has the media R2 or
credential binding, so the default cannot remove media. This mode does not
change the bucket setting, delete data or enable any optional integration.
When first activating media, select `configured`; both provider checks must
pass. Until the ElevenLabs workspace behind the Key Vault key is entitled to
Image & Video, `configured` stops in preflight with HTTP 402 and nothing is
uploaded. This switch does not enable sales voice or install its budget ledger.

### Company demo-request product discovery

The company contact page offers an unclassified enquiry only after the public
commercial Worker confirms support over its exact-origin, read-only
`GET /api/enquiries` capability. The company site can therefore release before
the commercial Worker without submitting a category the old Worker rejects.
The existing product choices and email path stay usable. The catch-all creates
an ordinary private Today enquiry, not a calendar booking, price package or
automatic email. Do not smoke-test the public POST against live sales data.

## Shared Backoffice delivery

Tracking [SAS-724](https://linear.app/workslip/issue/SAS-724/replace-duplicate-github-production-approvals-with-owner-only-dispatch).

The new **Shared Backoffice release** workflow follows an owner merge to `main`. It builds the pinned Boney Delivery snapshot, waits up to 45 minutes for the exact canonical `Tests` main-push run (`tests.yml`), and verifies the owner merge with Boney before building the commercial asset archive. While `COMMERCIAL_SHARED_RELEASE_ENABLED` is unset, the existing commercial release remains the production path and the shared workflow runs no job. Set `COMMERCIAL_SHARED_RELEASE_REHEARSAL` to `true` for an unprivileged run that only admits and builds. It retains its admission receipt and immutable assets for 30 days and never reaches the production jobs. Each rehearsal waits for the tests on a paid runner. As a standing rehearsal on every push it used 383 billed minutes in about 33 hours on 12–13 December 2026, and nothing was released, so unset the variable again after the review.

The 45 minutes cover the tests' 35-minute limit and up to 10 minutes in the queue; the `prepare` job has 75 minutes for the build, the wait, admission and upload. A newer push to `main` cancels the test run of the older commit, and that commit's release stops with `RELEASE_SOURCE_STALE`, as it did before. See [the newest `main` push wins](../../README.md#the-newest-main-push-wins).

When production delivery is enabled, a separate credential-free job waits for the canonical public website workflow on the same current `main` SHA. It verifies the successful deployment and smoke step, the retained receipt's artifact digest and workflow attempt, the receipt's successful smoke results, and the live website version. Editorial D1, R2 and feature flags alone can also match a previous website revision. The production job rechecks the public proof before requesting its broker identity, and the commercial adapter checks it before uploading and again before changing traffic. A missing, expired, failed, stale or mismatched receipt stops the release.

The production job passes the release to `Boney.Delivery run` and uses the existing Cloudflare provider adapter for the commercial Worker. The three delivery stages verify the archived asset digest, update only `mrsoftware-commercial`, and confirm the exact Cloudflare version at 100% traffic with the existing GET-only smoke. Retained evidence includes the public website workflow and receipt identity. The Cloudflare receipt records the previous traffic allocation. The manual recovery policy requires inspecting current traffic and both receipts before approving any separate rollback. The shared concurrency group serializes this path with the fallback workflow.

### OIDC trust and cutover

The repository currently uses the default GitHub OIDC subject. The committed OIDC consumers are the optional Azure Key Vault login in `.github/workflows/deploy-commercial.yml` for configured YouTube media or configured sales voice, and the proposed Cloudflare-token broker in `.github/workflows/release-commercial-shared.yml`. Both production jobs use the main-only `mrsoftware-commercial-production` environment. The public website deployment uses its Cloudflare environment credential. Inventory any additional callers and active Entra federations before changing the repository template. [GitHub OIDC subject templates](https://docs.github.com/en/actions/reference/security/oidc#customizing-the-subject-claims-for-an-organization-or-repository)

Keep the existing default-subject Entra trust for the legacy client while staging separate exact-match credentials for the prospective subjects. Confirm the ordered claim keys and resulting subject with the GitHub and Entra owners. Use repository owner ID `286907234`, repository ID `1367464772`, environment `mrsoftware-commercial-production`, actor ID `31623093`, and the exact `workflow_ref` and `event_name`. The broker matches `.github/workflows/release-commercial-shared.yml@refs/heads/main` and `push`. The existing optional-integration client matches `.github/workflows/deploy-commercial.yml@refs/heads/main` and `workflow_dispatch`. The issuer and audience are `https://token.actions.githubusercontent.com` and `api://AzureADTokenExchange`. Keep each credential bound to its own principal and purpose. Use the existing approved vault and grant the broker retrieval of only `commercial-backoffice-cloudflare-release-token`. [Microsoft Entra federation configuration](https://learn.microsoft.com/en-us/entra/workload-id/workload-identity-federation-create-trust)

Configure the approved broker client, tenant and vault as `COMMERCIAL_RELEASE_BROKER_CLIENT_ID`, `COMMERCIAL_RELEASE_BROKER_TENANT_ID` and `COMMERCIAL_RELEASE_BROKER_VAULT` in the protected release environment. The broker token needs the current release adapter's Workers, dedicated editorial and commercial storage, and Access preflight permissions on the existing Cloudflare account. The update mode retains existing media and voice safety checks. It stops before deployment if the base-only media or voice-preserve settings would remove an active integration.

Keep `COMMERCIAL_SHARED_RELEASE_ENABLED` unset while the unprivileged artifact run and the parallel trust are reviewed. Get that run with `COMMERCIAL_SHARED_RELEASE_REHEARSAL`, as described above. Save the current GitHub subject setting and exact Entra credential inventory. After the parallel subjects are staged, apply the repository template only in an approved window. Validate the new broker and the retained optional-integration trust with read-only identity checks before arming production. If authentication fails, disarm the replacement, restore the saved GitHub setting (`use_default: true` for the current configuration), and verify default-subject trust while both Entra credential sets remain available. Identity rollback is separate from a rollback of the serving Worker.

Enable `COMMERCIAL_SHARED_RELEASE_ENABLED` only for the approved replacement smoke. Compare the exact GitHub SHA, public website receipt, Boney `released` receipt, Cloudflare version and previous verified version. Keep the legacy workflow file as the rollback reference while proving the replacement. The normal shared workflow starts from an owner merge and refuses reruns. After an uncertain attempt, reconcile Cloudflare state and the workflow receipts before admitting another release.
