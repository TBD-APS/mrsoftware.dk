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
wrong backend prevents an enabled editor from starting. The rebuilt image
pins the corporate backend on the internal `livelyground-7b7407c4`
environment. Read back the Container App's ingress FQDN before rollout;
a different hostname requires a reviewed change, not a relaxed allowlist. The Azure origin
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
The text assistant has no publish operation and does not log prompts or answers.

An open, visible preview refreshes the draft in the background. A confirmed
MCP edit appears in that same view on the next check; the browser never
replaces unsaved local edits with another client's draft.


## Who gets in

Authy decides, through the person's role in the whole MR Software organization. An
**administrator** opens the editor for mrsoftware.dk, saves drafts, translates, fills the
picture places and publishes. Every other role, a role in one branch only and a role in
another organization get "No access to Platform CMS" with a button to sign out.

The Authy app Platform CMS must stay Managed, and the exact reviewed corporate
client/installation requires the signed scalar `authy_corporate_cms_access =
managed-explicit-admin-v1` as well as an active whole-organization administrator
role. The proof establishes explicit app access (including bootstrap accounts,
which cannot use their global recovery exception for this site). Authy rechecks
that proof and the grant on current access; the CMS backend independently checks
both. Unassigned, revoked, branch-only and unrelated roles remain excluded.
Do not release this editor until the exact scoped Authy issuer and matching
private CMS consumer are verified; missing proof fails closed. Keep other
shops' existing access policies and the corporate public pages unchanged.

## Publication from preview

For the versioned homepage catalogue, a separately enabled button can save the
currently displayed bilingual copy, verify the returned preview matches the
same text, and publish that exact draft after the administrator confirms the public
action. It does not publish a later draft after a race. The browser reports
“verified on the website” only after the canonical public homepage and Danish
homepage both return the immutable published content revision.

This needs the reviewed Platformy publish capability (no grant to
MCP) plus an explicitly enabled published projection on the private backend,
`MR_CMS_BROWSER_PUBLISH=true` and `MR_CMS_PUBLIC_HOME_RELAY=true` on this
browser origin. The relay exposes only a fixed, validated snapshot of already
public homepage copy. It does not forward credentials or expose arbitrary
document reads. The browser authoring/API routes still require the existing
Authy role and installation protections.

All 21 editorial fields in both languages are included, even fields that
were not edited in the current session. In the first release, compare the
private preview in Danish and English with the current public pages (the
editor links to both), since the stored catalogue defaults may differ from
the website's serving bundled copy. Never publish an existing draft simply
to turn the integration on. First establish the read-only projection and
verify the website remains unchanged; then review the exact saved version
and revision, and confirm the publication only as a separate action.
Follow Platformy's [owner release and rollback runbook](https://github.com/TBD-APS/platformy/tree/main/infra/cms-rebuild-host#owner-homepage-publication-reviewed-separate-from-media).
Media is a separate follow-up: Filey can supply versioned, explicitly approved
images or videos for named CMS slots. Never project Filey credentials or private
originals. Text preview and publication do not depend on Filey availability.

## English translation in the editor

**Oversæt til engelsk** fills the English text from the Danish. It sends the
filled-in Danish fields of the open page to `POST /api/cms/platform/translate`.
The origin forwards only `from`, `to` and the texts to the Platform CMS
operation `translate`, and the CMS asks Argos (`services/argos-translation` in
TBD-APS/platformy). Only an administrator, with edit permission, may translate, only
from Danish to English, and only for a page this editor may open. One request
carries 1 to 21 texts (one per homepage field in
`cms/azure-homepage-fields.mjs`, never more than 128) of at most 1,200
characters each. The Room keeps its own rules: Danish to English or back, at
most its two fields.

The timing is the same as The Room's. The origin gives the whole request 95
seconds, sign-in and site lookup included, and passes what is left to the CMS.
The editor gives up after 105 seconds, so a request that never settles still
unlocks it with "Oversættelsen tog for lang tid. Prøv igen." An answer with
other languages, another number of texts, a blank text or a text over 2,400
characters is refused as `translation_unavailable`.

Translating writes nothing. While it runs, the text fields and the page picker
are locked. The English fields fill in only if the Danish text is still the
text that was sent, and a blank answer is refused. The preview switches to
English, and every changed field shows its own Save, so the editor reads the
English text and saves the draft as usual. A translation longer than its field
is named in the status before saving.

The button needs the Platform CMS (`ca-platform-cms-prod`, root
`infra/cms-rebuild-host` in TBD-APS/platformy) to have the Argos queue
settings, and the queue roles for `rg-platform-cms-prod/id-platform-cms-prod`
in `infra/shared-storage`. Release both before this editor image.

## The Room private text browser transport

The optional Room scope belongs to a separately provisioned Azure browser origin,
not the MR Software editor or the public shop. The page is
`https://cms.hernordic.com/cms/` and the callback is
`https://cms.hernordic.com/auth/room-cms/callback` on the managed
Authy client The Room CMS, `cc51da09-446d-462a-9c52-5f4d23bd2752`.
The installation is `0cf85498-bd8b-5a2e-8d7a-41f971d13909`, the UUIDv5 of
the original `https://cms.theroom.mrsoftware.dk/`. This route sits beside the
`cms.mrsoftware.dk` browser. It does not replace that origin, its Worker,
or the `cms-browser-tunnel` credential. The public hostname is not routed.
Do not configure DNS, a tunnel, or a container until owner login on this
private route is proved.

In that separate origin only, `ROOM_CMS_BROWSER=true` requires the Room
editor image built from `cms/room-browser` and
`Dockerfile.azure-platform-cms-room`. Its `index.html` is marked
`data-room-cms-bundle="text-v1"`. The MR Software editor image does not
carry that marker and is refused. Building this image does not publish it,
start a container, or route the hostname. `ROOM_CMS_OWNER_OBJECT_ID`
is `98a546a2-9df6-4dc9-8099-43c68de799e3`. The private backend is only the
dedicated app's internal ingress,
`https://ca-the-room-cms-prod.internal.<environment-label>.swedencentral.azurecontainerapps.io`,
bound to its verified `ROOM_CMS_PRIVATE_BACKEND_SHA256`. The environment
label is not pinned. A name without `.internal.`, another app, or another
region is refused. The Platform bindings must use the client,
installation, organization and two-field catalogue above. `AUTHY_CLIENT_ID`
stays the existing Shoppy audience `07f7a70a-bb65-47a9-9bb1-267d20a82461` and
is refused as the CMS audience. The Room uses its own host cookies and
callback. The public relay, publisher and provider suggestions are refused.

Authy decides who gets in, from the person's role in the whole shop
organization `1f6cd8b0-dff1-4f38-94b0-073cc61c93eb`. An employee may save
drafts, and an administrator may also publish and roll back. A role in one
branch or another organization gives nothing. Keep the Authy app Managed: the
token then carries the role only while The Room CMS is allowed for the person,
so access is given and removed in Authy, without a setting or a release here.
The CMS service checks the same role on every call. The private language
reviews stay with the account in `ROOM_CMS_OWNER_OBJECT_ID`.

The Room image packages that two-field editor for `page-room-home`, with a
private hero preview. Danish and English update as you type. The preview
action is not a link, and saving does not publish. It does not register
Authy, deploy Azure, change the store, or replace the MR Software browser
image. The website publisher does not upload this image. Owner login,
save/reopen, cross-installation denial and an unchanged public page stay
required.

The same origin can publish that saved draft and roll back to an earlier
published revision. Saving still leaves the published text unchanged.
`GET /api/cms/room-published` returns only the published headline and lead
for the public storefront to read. A later draft is not included.
The storefront origin is `ROOM_PUBLIC_ORIGIN`, default `https://hernordic.com`.
The previous shop host `https://theroom.mrsoftware.dk` stays an accepted
legacy origin for CORS and for the CMS site binding. Shop API reads try the
configured origin first, then that legacy host, because those reads refuse
redirects. The CMS uses `cms.hernordic.com`. The previous hostname redirects editor bookmarks and keeps serving public reads for older bundles.
The response is checked before it is returned. The homepage relay, publisher
and suggestion switches stay refused. This change does not set the
publication switches or the shop URL, and it does not deploy the editor image.

The Room editor can also translate. **Oversæt til engelsk** sends the
filled-in Danish headline and lead to `POST /api/cms/room/translate`. The
origin forwards only `from`, `to` and the texts to the CMS operation
`translate`, and the CMS asks Argos (`services/argos-translation` in
TBD-APS/platformy). Anyone who may save drafts may translate, only
from Danish to English or back, and at most the two fields. The origin gives
the whole request 95 seconds, sign-in and site lookup included, and passes
what is left to the CMS, which waits up to 90 for Argos, which may start
from zero replicas. Cloudflare waits 100 for this origin, and the editor
gives up after 105, so a request that never settles still unlocks it. Translating writes
nothing. The English fields fill in, the Danish fields stay locked until the
answer arrives, an answer for Danish text that has changed is dropped, and
the draft is saved and published as before. The button needs the CMS image that
accepts `translate` for The Room and the Argos queues from platformy
(`infra/room-cms-host`, `infra/shared-storage`); release those before this
editor image.

**Publish The Room CMS browser image** (`cms-room-browser-publish.yml`) is
the one way the Room image reaches `platform/cms-browser`. Only the owner
starts it, on main, with the ID of the successful **Build The Room CMS
browser image** push run for the current main commit. It waits for that
commit's Tests, then checks the retained artifact, its checksums and its
receipt. It pushes that exact image as `room-git-<sha>-a<artifact>` with the
CMS browser publisher identity, pulls it back and compares the image ID, and
prints the digest. It changes no app. `infra/room-cms-browser` in
TBD-APS/platformy takes that digest in a reviewed plan, with the same
cloudflared digest and tunnel secret version.

### Several shops, one editor image

`cms/room-shops.mjs` describes every shop the shop editor may serve, one entry each. A running
editor serves exactly one of them. `PLATFORM_CMS_INSTALLATION_ID` picks the entry, and the other
settings above must repeat that entry's values, so settings mixed from two shops are refused. The
private backend is then `ca-<site>-cms-prod` for the entry's own site key. A second shop therefore
runs as a container of its own, from the same image, with its own Authy client, address, database
and private CMS. HER NORDIC is the only entry today. The organization-wide
staff role policy above is reviewed only for HER NORDIC. A new shop remains
owner-only even when it shares that organization; extending staff access requires
its own reviewed policy in both the editor and CMS service.

To add a shop, copy the values of its own file in TBD-APS/platformy
(`services/cms/src/Shared/shops`) into a new entry. No other code changes. The entry holds:

- the editor's address, the Authy client, the organization, the installation, the storefront's
  client, the owner and the catalogue version. An installation, a client or an address that another
  shop already uses stops the editor from starting.
- `page`, which is all the browser gets: the site key, the brand, the storefront's address, the
  document, the two text fields and the menu's own captions. A shop whose menu and footer are fixed
  leaves `labels` out. Its editor then has no page for them, and the broker refuses a layout with them.
- `danishOnly: true` in `page` for a shop that writes no English. The editor then shows one field
  for each text, sends no `en`, and the broker refuses a request that has one. Translation and
  language candidates are off for that shop.
- `groups` in `page` for a shop with product groups, such as `{ grooming: { da: 'Grooming' } }`.
  The keys and their order repeat the shop's file in platformy. Such a shop also needs `labels`.
- `realPage: false` in `page` for a shop whose own page cannot show a draft. The editor then draws the
  page itself, hides **Redigér på rigtig side**, and its content policy allows no frame.

The CMS reports `danishOnly` and `groupKeys` when the editor opens. If only one of the two knows the
shop as Danish only, or as a shop with groups, the broker answers `stale_installation` and the
sections stay closed. Correct the entry or the CMS before anyone writes. The CMS decides which
groups there are, so a group that only the CMS knows is listed under its key until somebody names it.
`tests/helpers/room-second-shop.mjs` has two made-up shops: one with groups and captions, and one with
a single page of packages and a fixed menu.

A shop's public description (`/api/shop/<site>/cms/site`) names the parts of each page. `packages` is a
locked part that says the packages are edited in the backoffice. It shows no prices, so a shop that sells
by quote needs no product list for the editor.

## Private full-layout homepage preview

An administrator of MR Software opens the current public renderer by default in a dedicated inert iframe, not a second mock of the homepage. The exact `https://mrsoftware.dk/cms-preview/{da,en}/` routes render the same homepage layout and already-public media, with only the preview bridge script; no consent/analytics scripts, forms, navigation or outbound requests beyond the same-origin public assets. They serve no private data, are no-store/noindex, and permit framing only by `https://cms.mrsoftware.dk`. The signed-in editor sends the current 21 plain text values via a nonce/version/sequence-bound `postMessage` to that exact iframe origin; they are never in a public URL, server request, cache or storage. The frame accepts only its actual parent and returns only a selected field ID. The editor keeps session checking even while fields are dirty, and clears the frame on sign-in or scope denial. The editor labels the source underneath the draft: published CMS, intentional bundled copy, last confirmed but stale, or CMS unavailable. The old packaged layout remains a labelled fallback when the new public path is unavailable. The exact preview endpoints deliberately refuse www and other aliases, queries and non-GET/HEAD methods; unlike visitor links they do not redirect to another origin.

Release the compatible public image first, with the existing catalogue/publication configuration unchanged. Verify the inert route and canonical public homepage content; then publish/deploy the private editor image and verify who gets in, responsive direct editing and no public text revision change. Refresh the editor after the deployment. Saving and publishing still use the existing exact-version workflow and an explicit confirmation.

The current catalogue covers 21 text fields across all six homepage sections in both languages; fixed header/footer labels, brand names, and other pages are not yet editable in this layout. Expanding that scope needs additional versioned catalogue fields and an independently reviewed activation.

## Pictures and films

"Billeder og film" lists every place in `cms/site-media-slots.mjs`. When the CMS
behind it has a store for files (`site_media` in Platformy's
`infra/cms-rebuild-host`), an administrator can also fill a place, save a draft, publish
it and take it back. Without a store the CMS answers `unknown_operation`, and the
list stays a list. There is no switch in this image.

- The browser calls `media-read`, `-upload`, `-save`, `-publish`, `-undo` and
  `-file` under `/api/cms/platform/`. `cms/site-media-gateway.mjs` checks each
  call and each answer; Platform's `site-media-*` operations do the work and
  decide who gets in.
- `media-upload` is the only call that is not JSON. It carries one WebP or JPEG of
  at most 4 MB, or one MP4 of at most 24 MB, and passes it on as it arrives.
- The editor draws every picture again, at most 2240 pixels wide with a 900 pixel
  copy for phones. That also removes the camera's notes. A film keeps its bytes,
  and its first frame becomes the picture that stands there until it plays.
- A draft has no address. The editor shows it from memory, so the page allows
  `blob:` pictures and films.

Release in this order: the CMS image with the store, this editor, the public site
with `published_media`, and last `site_media.publish`. Before the last step an
administrator can save drafts, and nothing can be published that the site does not show.

## The Room's content modules

Open `/cms/#butik/product/da` or `/cms/#butik/product/en` to edit the blender page. **Gå til sektion** jumps past
the locked product, videos and demonstration. **Tilføj sektion** inserts a section on the selected page. Drag the bar or
use **Op** and **Ned** to change its position. The buttons inside a gallery, comparison, benefits, steps, trust
or included section change its own items on both languages together. Image choices use the approved library
described below. **Vis uden værktøjer** shows the draft order without the section controls. Saving a draft and
publishing remain separate actions for the entire bilingual document.

The private Room browser obtains a read-only summary for SKU 100001 and up to three related articles through
`room-product-preview`. It reads pictures and video posters via `room-product-picture`. Both require the scoped
Room owner session. The server calls only fixed public shop endpoints, without credentials or draft data. Product
facts and buying controls are abbreviated, the films use stills, and checkout is inert. A failed shop read
leaves the editorial sections available. The shop must support the named blender route in Shoppy PR #756 to
show published product sections there. The curated Mint page uses the same layout.

The installed profile supplies video titles and posters. The videos appear between the buying controls and
the demonstration. Editable sections follow the demonstration, with related articles last. An empty video
list hides the group. Older installations without a profile keep the two bundled videos after the sections.
The preview uses Source Sans 3 (see `cms/room-browser/source-sans-3-OFL.txt`) and The Room's tour parts
from Shoppy b2a11a8. When those assets or the surrounding product layout change, compare the two widths
in `tests/ux/room-modules.pw.mjs` with Shoppy's `tests/ux/room-sections.suite.ts`.

### Page overview and site profiles

The existing Room editor reads one installation profile from Shoppy when Platformy
reports `supportsV5`. Open `#butik/home/da` and expand **Sideoverblik**. Each
page uses the same component controls, language selector, draft and publication.
The profile supplies titles, enabled pages, brand, featured SKU, colours, template
defaults and public photo names. Existing deployments without that capability
keep their front page and product controls. The module flag still applies.

The store owns prices, availability, article bodies, account, forms and purchase
flows. The preview places content around these fixed elements. The film and tour
use stills. The article selector previews an example of a shared article template.
Changing its additional sections affects every article in that language. The
newsletter keeps its own enablement flag. There are no checkout or legal templates.

The private broker reads only the installed store's public profile, catalogue,
campaign, editorial and capability endpoints. It never forwards the owner session
or draft to the store. A submitted preset is a key into the installed theme. The
broker checks page, slot and picture references before saving or publishing v5.
The owner can choose the following sections alongside the text and photo modules.

| Module | Holds |
| --- | --- |
| Kampagnebar | One bar for every page, with an optional end time and button. The shop counts down and removes it at that time. |
| Stort banner | A picture, an optional MP4 clip and an optional button. The picture shows until the clip is ready. |
| Tryghedsrække | Two to four promises, each with one of six icons. |
| Sammenligning | Two named columns and two to eight rows. Write only what can be proved. |
| Det følger med | Two to twelve parts, each with a picture. |
| Billedfelter | Up to twelve movable pictures with bilingual alt text, headings and captions. |

A v5 layout holds up to 48 blocks across pages, subject to the backend size limit.
Defaults are virtual. Only changed slots and added blocks are stored. An empty
picture list explicitly clears its default. A slot stays on its page. Only the
content inside repeatable sections and the added sections can be reordered.
Menu and footer labels keep their existing bilingual format.

Keep `cms/room-browser/room-contract.js`, the shared `room-modules-v5.json`
example in Platformy and the Shoppy reader in sync. Update Shoppy and then the
CMS browser and broker before enabling v5 in Platformy. Verify a private save,
reopen it and compare both languages and sizes before the first publication.
An older backend cannot reopen a stored v5 draft.

- `GET /api/cms/room-modules-published` validates the complete layout. The shop
  opts in to v5 with `application/vnd.shoppy.room-modules.v5+json`. A v4 client
  keeps its labels and receives up to 16 compatible blocks. Responses vary by
  `Accept`. Invalid layouts are withheld.
- `GET /cms-media/{assetId}` answers with a PNG, WebP or MP4 file that the
  published layout uses, at most 4 MB. It forwards one plain `Range` and returns
  `Content-Range`, because Safari plays a clip only in ranges. No cookie, token
  or other header from the visitor is sent on.

The media picker combines the site's WebP pictures with the approved CMS
bundle (`Cms__RoomMediaRoot`). Only the approved bundle can provide an MP4.
The private editor fetches previews through `room-site-picture` and
`room-media-preview`. Device uploads and arbitrary remote URLs are unsupported.

Release this image before `room_modules_enabled` is switched on.

### Product groups and a Danish-only shop

A shop with product groups edits them under **Menu, grupper og sidefod** (`#butik/links/da`). Each
group has a place in the order, a choice for the menu, a choice for the front page, a name and an
optional short text of at most 240 characters. The shop decides which products a group holds. The
groups are part of the same draft and publication as the sections, and the publish dialog lists them.

- Until the first save, the editor shows the shop's own order and names with everything shown.
- A group that joins the shop later is last on the list and shown nowhere until somebody chooses it.
- The front page preview shows the chosen groups where the site profile has the section `groups`.
- `room-draft` and `room-edit-draft` carry the groups to the shop's own page.

Such a shop, and a shop that writes only Danish, always publishes `room-modules-v6`, whatever the
visitor's `Accept` says. No other shop can. The example is `tests/fixtures/room-modules-v6.json`, a
copy of the contract in TBD-APS/platformy (`services/cms/contracts`). Keep the two in step.

### Private candidate-language proposal bridge

The existing Room owner session may request `POST /api/cms/room/locale-proposal`
on the dedicated CMS browser only. The request names the exact existing
context, saved bilingual draft version and revision, and one of sv, nb, de,
fi or nl. The broker binds the server-selected document and target, checks
the existing read/edit grant, exact catalogue, Origin and CSRF header, and
forwards to the private Platformy `room-locale-proposal` operation. It rejects
arbitrary source/fields, other installations and malformed or unbound proposal
responses; no anonymous, public storefront, corporate or other tenant path is
added. The same 95-second deadline covers session, lookup and translation.
Response is private/no-store/noindex; it names the actual correlated Argos
job and hashes. Raw proposal strings are untrusted text, not markup.

This proposal operation remains read-only. The Room-only owner broker also supports three private durable review POST paths beneath `/api/cms/room/` when the trusted backend implements them:

- `locale-review-read` requires existing `context` and candidate `locale`.
- `locale-review-record` additionally requires exact saved DA/EN source `expectedVersion`, `revision`, nullable `expectedReviewVersion`, and opaque `key`. The server generates trusted raw text and provider provenance; the browser never supplies them.
- `locale-review-edit` additionally requires exact `expectedReviewVersion`, `reviewRevision`, `key`, and `edited` object with both existing text field IDs. It cannot replace saved raw text or provenance.

The broker binds all three to the existing owner grant and catalogue; it rejects a stale installation, DA/EN as candidates, malformed backend receipts, wrong-locale drafts, or additional browser fields. Audit actor/time stays backend-side. A backend without explicit `Cms:RoomLocaleReview=true` capability returns 404; the UI must preserve DA/EN editing. This source increment changes no production configuration, permissions, publication or public language routes.

The native `cms/room-browser` bundle is the editor shipped in the Room Azure
browser image. Its **Private sprogkladder** panel opens only for an editing
owner; a saved complete DA/EN source is required before requesting a candidate.
Open the panel to reopen a stored candidate; select one of the five planned
languages. If the private review capability is disabled, the panel uses the
read-only proposal and clearly says corrections are not saved. When the
capability is available, a proposal records trusted raw evidence privately and
the two edited fields reopen after a reload; saved raw text remains escaped and
unchanged when a correction is saved. Raw evidence can contain literal markup-like
characters; it is displayed as escaped text and invalid corrections cannot be
saved. The same mutation key is reused after an unconfirmed response, including
when the panel was closed and reopened while the request was in flight. Changed
source invalidates the displayed review and
requires a new proposal. Existing bilingual preview, text publish/rollback,
media and content module controls stay unchanged. There is no candidate
publication action. This does not switch on the capability or any public locale.

### Real guest renderer editing

The editor keeps the draft and alone saves and publishes. `shop-frame.js` opens the shop's own page for both uses, in a cross-origin
frame that cannot reach the editor's document, cookies or requests: "Vis uden værktøjer" shows any page, and "Redigér på rigtig
side" also takes edit intents on the front page and the product page. The editor checks the frame, its origin, the version, the
current field or section and the action before it changes the draft. Private files go along as approved Blob bytes and stay in memory.
There is no copy of the shop on the CMS origin and no relay for its requests.

- A new section is on the page at once, also before its words and pictures are in. Saving still asks for both languages.
- When the shop cannot show a change, the page keeps the draft from before and a note says so. Nothing can be changed on the page
  until the draft is put right in the fields and shown again.
- When the page does not open, staff get the simple editor with the same draft and can try again with the same button.

Release the shop first. An older shop does not know the edit messages, and the editor then stays with the simple view.
