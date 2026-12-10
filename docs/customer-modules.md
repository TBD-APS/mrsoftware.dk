# Authy customer modules

The website consumes the original published Boney Node feature-flags SDK 0.3.0
from `packages-2026.12.06` (source
`a1e181063992108739c877d23a178d0f53ab121a`). The complete producer manifest,
original package archive and publication selection live in
`vendor/authy-standard/`. `tools/verify-authy-standard.mjs` verifies those bytes
and the actual dependency/lock before every commercial build. The existing
`vendor/boney/` packages keep their original provenance.

## Installed capability and native access

`authy.features.json` installs `newsletter-delivery` for the logical product
`mrsoftware-website`. Installation does not enable a customer choice. Authy is
the sole customer-choice authority; only the explicitly configured module owner
may change that choice. This app has a read-only machine connection, not a
feature write endpoint or a grant to ordinary customer administrators.

Authy sign-in still verifies the private host, issuer, audience, signed
identity, current access and the listed people. Native origin checks and all
record/revision rules still apply. Neither a sign-in subject/email nor a request field selects the
Authy customer. The fixed deployment-owned mapping is separate from the human
session. `/api/v1/features` is a private, no-store, GET-only metadata endpoint
with no query or tenant override. Missing or malformed reader settings leave the
native session available with unknown module scope; only the optional module
closes. Release preflight still rejects partial configuration. This legacy HTTP application does not install
or claim an MCP endpoint.

Only sending an approved newsletter needs the optional module. Public company
pages, demos, private login, subscriber consent, drafts, preview, approval,
export and public one-click unsubscribe remain independent of Authy availability.
New sales work belongs to Saley; new YouTube work belongs to Filey. Their legacy
paths and data are preserved here until their separate verified cutovers.

## Connection contract

The normal protected commercial release accepts this complete row:

| Setting | Meaning |
| --- | --- |
| `AUTHY_FEATURE_CLIENT_ID` | Authy's registered website application GUID |
| `AUTHY_FEATURE_CUSTOMER_ORGANIZATION` | Explicit customer organization GUID |
| `AUTHY_FEATURE_MACHINE_CLIENT_ID` | Authy metadata-reader machine registration |
| `AUTHY_FEATURE_AUDIENCE` | Exact registered machine audience GUID |
| `AUTHY_FEATURE_CONNECTION_ID` | Exact registered machine connection GUID |
| `AUTHY_FEATURE_PRIVATE_JWK` | Protected ES256/P-256 private signing key secret |

The original SDK owns assertions, token exchange, tuple checks, current feature
reads and scope validation. There is no custom token endpoint, identity header,
local allow-all mode, human-token substitution or last-positive fallback. An
absent row leaves the optional delivery module unavailable; partial/invalid
configuration fails release preflight before cloud reads. A release cannot
silently drop an existing reader. The first five fields are Worker metadata;
the private key is only written to a mode-0600 temporary secret file, removed in
`finally` on success and failure. It never enters public assets, Worker vars,
release receipts or logs. No secret value belongs in repository files.

## Sending and recovery

The server checks current choice before claiming an approved campaign and again
immediately before its one provider request. Disabled returns
`403 feature_disabled`; unavailable, revoked or wrong scope returns
`503 authy_features_unavailable`. Operational sending configuration, documented
consent, pinned audience, current revision and explicit confirmation are still
required even when Authy enables the module.

If the second check denies a known unsent claim, a compare-and-swap restores its
approval and advances the revision. No message has been submitted. Sending later
requires the new revision and another explicit confirmation. The known-unsent
error carries only that campaign/revision cursor. The editor applies it only to
the same approved campaign, retains mounted input and edit locks, clears the old
confirmation and waits for a fresh explicit action; it never retries or redraws
a draft because of metadata recovery. Once a provider
request has started, the existing accepted receipt or uncertain hold is retained,
including during a module pause. Recovery never replays that request. Receipt
inspection is core recovery access, not a licensed delivery operation.

The Newsletter screen shows current customer status and its exact Authy
management link, refreshed by a read-only check, focus/visibility and a 30-second
poll. Unknown decisions disable only delivery. Unsaved editor input and native
approval locks remain intact; metadata checks never redraw or submit a draft.
Native access expiry removes the private view. No reader, customer grant,
feature activation, email or deployment is created by source adoption.

## Verification and release

`npm test` builds the actual commercial assets and runs native Node, signed
production Worker/D1, public/private browser and standard UX checks. Dedicated
regressions exercise the original SDK with signed synthetic transports, exact
customer scope, malformed publication bytes, off/outage, both claim boundaries,
known receipt/unknown outcome, explicit retry revision, native sign-in and public
unsubscribe. Browser journeys cover desktop and phone navigation, metadata-only
recovery, retained drafts and delivery locks. Tests do not send real mail.

Source merge, normal protected manual release, exact serving-version check and
runtime/customer configuration are separate evidence. The existing main/owner,
production environment, rollback, provider reconciliation and concurrency gates
remain in force. A source PR does not authorize provisioning or activation.
