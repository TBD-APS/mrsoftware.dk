# Website editorial CMS

The public Worker `mrsoftware` renders approved website content on both languages of the homepage, the Workslip product page and the Choices story. The `mrsoftware-commercial` Worker authenticates private editorial requests on `https://backoffice.mrsoftware.dk`. Both Workers use the dedicated `EDITORIAL_CMS` D1 binding with scope `website / mr-software / company`. [Pinned Boney CMS v1 source](../vendor/boney/cms-v1/SOURCE.md)

## Private operations

Backoffice opens on [CMS](https://backoffice.mrsoftware.dk/backoffice/). It lists
the parts of the homepage and the Workslip product page as cards with a picture of
each part. Opening a part shows its picture with a numbered box around every text
that can change, and the Danish and English fields with the same numbers. The
pictures show the English page as it was built; an English text that differs from
it, whether published, saved or being typed, is drawn over its place. Editors
can save every text, the homepage hero button and customer story link, and the
homepage pictures and film as drafts, then review and publish them in Live preview.
Each part has its own address, such as `/backoffice/?page=home&section=who`. The
[Feature flags](https://backoffice.mrsoftware.dk/backoffice/feature-flags/) page
shows the active backoffice switches and the current Authy newsletter delivery
decision.

Plain fields in Backoffice edit in place. The name sits above the value,
and the value reads as plain text, with "-" when it is empty. Click the value
and type: there is no box, only a line under the text while you edit. When the
text differs from the saved draft, **Cancel** and **Save** appear under it.
Escape cancels, and Enter saves a one-line text. The info button next to a
field's name shows its length limit.

**Rich text** is available in both the section editor and Live preview. In
Live preview, choose **Redigér**, then select the marked body text. Click or
tap the body text to open the editor. On desktop, press **R** while the body
control is focused. The toolbar's **Rich text** button opens the selected
field, and ordinary typing in an input preserves **r**.

Field types are defined in `cms/editorial-formatting.mjs` and recorded in the
private page catalogue. Body fields support paragraphs, subheadings, bulleted
lists and numbered lists. Short description fields support inline formatting
and links within a paragraph. Both support bold and italic. Select text for a
mark or link, or select a line to change its block type. Links accept HTTPS,
same-site paths starting with `/`, and section anchors. The allowed output is
`p`, `h3`, `ul`, `ol`, `li`, `strong`, `em` and `a` with a validated `href`.
All text and link attributes are escaped. Titles, labels and separate URL
fields use the existing plain inline editor.

Choose **Use formatted text**, then **Save draft** or **Gem kladde**. The
existing Boney v1 plain-text draft remains valid. Structured blocks use
version 2 formatting metadata alongside that text in the immutable revision.
Earlier inline offsets still load. The public page uses the same renderer
after explicit publication. Additional machine-translated previews show
translated plain text because the saved positions belong to the source text.
Page-section layout, movement between sections and arbitrary styles remain
outside the body-field controls.

**Beskriv en større ændring** opens a private request from the section editor
or Live preview. In Live preview the selected section supplies the context.
Write a description and choose **Gem til gennemgang**. Signed-in CMS
editors and publishers can read saved requests, and only CMS editors with
authoring enabled can add them. Requests use a separate private address in the
existing D1 store. They do not change content drafts or publications, invoke
translation or AI, or send the description to another service. The retained
limit is 64 requests per page. The change adds no D1 schema migration.

POST the Boney v1 arguments to `/api/cms/v1/{operation}` or call `cms_v1_{operation}` over stateless Streamable HTTP at `/mcp/cms`. Browser API calls use the Authy session cookie and `X-Requested-With: MRSoftware` from the same origin. By default an MCP client can send an Authy access token for the Backoffice client as `Authorization: Bearer`. The Worker verifies the issuer, audience, signature and current access on each request and maps that person's `sub` (their Entra object ID) to explicit CMS roles. The Worker returns private responses with `no-store`. [Backoffice sign-in](operations/backoffice-authy-sign-in.md) · [MCP HTTP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

Editors can save a draft and use `preview` to inspect the exact revision and its localized diff. Publishers can approve and activate an exact revision, roll back to a previous publication, or withdraw the current one. Publication requires the selected revision to remain the latest draft: saving a newer correction makes an older approval preview-only until the latest draft has been reviewed. Earlier publications remain available through the separately guarded rollback operation. Both roles can read and preview. Each write requires its own idempotency key and expected document version.

Every MCP write and every publisher API operation takes two requests. Submit the operation arguments to obtain `status: "confirmation_required"`, a localized `preview`, `confirmationToken` and `expiresAt`. The client shows the preview and asks the signed-in person to confirm. Submit the same change arguments plus the returned token and a client-generated `idempotencyKey` to commit. The token expires after ten minutes and binds the actor, transport, operation and exact change arguments. A fresh permission and feature check and a D1 version check govern the commit. Retry with the same token and key after a lost response. After expiry, inspect `read` or request the same operation with the exact key and arguments to recover an already committed receipt. Drafts through the backoffice and API save with the regular v1 arguments. The existing Vite CTA editor operates on checked-in files.

### ChatGPT and Codex sign-in

1. Enable the [managed ChatGPT client in Authy](https://github.com/TBD-APS/authy/blob/main/docs/identity-platform.md#chatgpt-and-the-website-cms).
   The exact resource is `https://backoffice.mrsoftware.dk/mcp/cms`. Check
   the editor's application access and Backoffice role.
2. In **Release owner-merged commercial app** choose **update** and
   **cms_mcp_mode → chatgpt**. The protected release verifies the issuer,
   registered public ID, resource, exact redirect and issuer identification
   before staging the Worker. Subsequent releases preserve the profile when
   all serving versions agree. The public website has no connector setting.
3. Expect an anonymous MCP call to return `401` with a `resource_metadata`
   challenge. Create a fresh OAuth connection in ChatGPT with the exact
   resource URL above and dynamic client registration. Leave scopes empty.
   The discovered authorization and registration URLs must belong to
   `authy.mrsoftware.dk`. An older Cloudflare connection can retain its original
   issuer even after a reconnect.
4. Complete sign-in with an approved editor and run `cms_v1_read`.
   The signed token must name the exact MCP URL in `aud` and the configured ID
   in `client_id`. The Worker checks both claims, current Authy access and the
   existing CMS role. Browser sign-in continues through the Backoffice client.

To remove the built-in profile, select **cms_mcp_mode → disable** on an
approved update. Verify that discovery is off before withdrawing the Authy
setting. Separately registered public clients still use the protected
`CMS_MCP_AUTHY_CLIENT_ID` variable, an exact registered callback, PKCE S256
and token authentication method `none`. A conflicting protected setting
stops the ChatGPT rollout. Changing that setting requires its own review.

## Live preview in Backoffice

Open **Live preview** and select the homepage hero, the Workslip case on the homepage, the other homepage texts or the Workslip product page. The selected draft is refreshed while the preview is visible. Save a draft via CMS, API or MCP to see the change in place. Switch between Danish and English in the toolbar. Publishers can choose **Udgiv** and review the exact revision on screen before confirming. This records the approval and publication through the existing API. If the draft changes during confirmation, review the latest preview. While an entry is published, publishers can choose **Tidligere versioner** to see how an earlier publication differs from the site, then put it back or take the entry off the site, with a reason that is kept in the audit trail. The list holds publications from the latest 50 audit entries that were never withdrawn; a withdrawn version cannot be put back, so save and publish a new draft to show CMS text again. [Live preview](https://backoffice.mrsoftware.dk/backoffice/cms/live/)

Open **Aktivitet** to see who saved, approved, published, put back or took off what across the whole website, newest first, with the reason where one was given. Filter by part of the site or by account, choose **Vis ændringer** to see the texts a version changed from the draft before it, and open the part in Live preview. An account on `BACKOFFICE_PEOPLE` shows its work email; any other account shows as unknown with the last four characters of its Authy subject. A change made over MCP is recorded under the account the client signed in with, so the list cannot tell which client made it. The list holds the latest 50 audit entries of each entry and the newest 200 in all. **Vis ændringer** compares texts only, not pictures or formatting. [Aktivitet](https://backoffice.mrsoftware.dk/backoffice/cms/activity/)

Open **Sprog** to see how far the Argos translation drafts are: one row for each part of the site whose page has chosen languages, one column for each language chosen on any page. A cell is **Klar** (all text of the newest Danish draft is translated; the link opens the draft in Live preview), **Sendt**, **Venter**, **Mislykket**, **Ikke startet** (the newest draft was never sent in that language), **Forældet** (only an earlier Danish text was translated) or a dash where the language is not chosen for that page. An editor can choose **Prøv igen** on a failed cell: the queue never resends a failed text by itself, so this puts it back in line with its attempts counted from zero. The page does not choose languages or start a translation: languages are chosen for a whole page under **Redigér** in Live preview, and a cell that is not started or outdated starts when that part is saved again. The queue sends at most six pieces of text at a time, so many languages on many pages take time; the page shows how many are sent and waiting. It needs the Argos queue to be enabled. [Sprog](https://backoffice.mrsoftware.dk/backoffice/cms/languages/)

Save a `home-hero` draft from CMS, the API or MCP, then open **Webstedets indhold**. The screen compares the Danish and English hero with the published CMS revision and shows the changed fields, including the button's destination. It uses the checked-in homepage fallback for comparison before the first CMS publication. **Åbn forsiden** opens the selected language on the live site. With publishing enabled, publishers confirm **Godkend revision** and then **Udgiv revision** separately. If another revision is saved during review, **Hent seneste** loads the newest state for a fresh confirmation. [Webstedets indhold](https://backoffice.mrsoftware.dk/backoffice/cms/)

Editors can choose **Redigér**, then click a marked field to type in place or open Rich text according to that field's type. For the homepage hero and case, select a replacement image or hero video beside the media. **Gem kladde** saves both languages and the selected files in the same revision. Editing those entries through MCP carries the selected media into the new draft.

`home-page` and `workslip-page` use the shared `fields` block. Call `cms_v1_read` for the entry to find the admitted field IDs and bundled copy in `page.fields`. When drafting, send each desired override as `{ "id": "hero-heading", "text": "…" }` inside the locale's `{ "kind": "fields", "fields": [...] }` block. Include any earlier overrides that should carry forward. An empty list keeps the bundled copy for that language. The existing `home-hero` and `workslip-case` entries own their headline, case body, link labels and selected media.

The CMS pictures come from `npm run build:cms-snapshots`, which opens the English pages in Chrome, photographs each part with editable text and records where each text sits. Run it after adding, moving or removing a `data-cms-field`, and commit `commercial/src/assets/cms-snapshots/` and `commercial/src/data/cms-snapshots.json`. `tests/cms-snapshots.test.mjs` fails until every editable text has its place in a picture.

The public and preview renderers use the same `data-cms-field` IDs on the existing pages. The Backoffice build checks the English and Danish ID sets and generates the private catalogue from those pages. Add a field once to the English template or its generator, then regenerate the Danish pages with `npm run build:locales`. Public delivery uses the exact approved per-page revision and reports it as `X-Cms-Page-Revision`.

### Translation suggestions

When the Argos service is configured, edit the text in one language and choose **Oversæt og gem**. Backoffice passes the changed fields to Argos, saves the two languages as one draft, and opens the translated preview. Choose **Gem kladde** when you want to save your own edits in either language, including corrections to a suggestion. The media and link destinations use the existing localized draft values.

Call `POST /api/cms/v1/translate` or `cms_v1_translate` with the document, `expectedVersion` from `read`, `sourceLocale`, and the edited fields as `{ id, text }` objects. For the homepage hero, use `heading`, `emphasis` and `cta-label`. For the Workslip case, use `heading`, `body` and `link-label`. Use the IDs from the page catalogue for the other text fields. Apply the returned fields to the target locale of the draft, keep the remaining fields, and use the normal draft preview and confirmation. Translation requires the editor role and the current authoring version.

Set `CMS_TRANSLATION_ORIGIN` to the verified HTTPS origin in the protected Backoffice release environment and install the app's `CMS_TRANSLATION_TOKEN` as a secret on the commercial Worker. The release verifies the origin and secret binding on the uploaded version. Refresh the connected MCP app's tools to discover `cms_v1_translate`. [Argos Translation service](https://github.com/TBD-APS/platformy/tree/main/services/argos-translation)

Uploaded JPG, PNG and WebP files can be up to 10 MB. Homepage videos use MP4 up to 64 MB. Backoffice streams files into the private `mrsoftware-editorial-media` R2 bucket. The public Worker serves a file when the current published revision references it. To activate uploads, provision that bucket and set the repository variable `EDITORIAL_CMS_MEDIA_BUCKET` to its name. Release the public Worker with the binding first, then release Backoffice. The Backoffice release checks the serving public Worker before enabling uploads.

## Ask for a picture from Filey

Every part with a picture has a chat. An editor writes which picture they want, in Danish or English, such as "et nyt billede af roller". The answer shows matching pictures that a person has approved in [Filey](https://github.com/TBD-APS/filey/blob/main/docs/approved-pictures.md). **Use this picture** copies the chosen one into the CMS as an unsaved change with a suggested description. The editor checks the description and saves the draft. Publishing is the same as for an uploaded picture.

- **How it searches:** words such as "jeg vil have et billede af" are left out, and the rest is looked up in the file names and idea titles in Filey. When nothing matches, the answer says so and shows the pictures that fit the part, or else the newest ones. No AI service is used, and the chat cannot draw a new picture.
- **What is copied:** the exact bytes that were approved. Backoffice compares them with Filey's checksum, accepts JPG, PNG and WebP up to 10 MB, and stores the same picture only once per entry.
- **API and MCP:** call `pictures` with `{ "document", "wish" }`, then `picture-copy` with `{ "document", "picture" }` to get the media key. An MCP client sends that key in `cms_v1_draft` as `media.image` with a Danish and an English `alt`, and confirms the draft as usual. Both operations require the editor role.

### Connect Backoffice to Filey

Backoffice reads Filey with its own machine connection in Authy. The key never reaches the browser, the chat or GitHub.

1. Create a P-256 key pair. Store the private key as a JWK in the secret `CMS_FILEY_PRIVATE_JWK` on the commercial Worker.
2. A superadmin registers the connection in Authy under **Forbindelser mellem apps**, with Filey as the receiving app and the public key.
3. Give Filey the connection's ID and release Filey, as described in Filey's documentation.
4. Set these repository variables and release Backoffice:

| Variable | Value |
| --- | --- |
| `CMS_FILEY_MACHINE_CLIENT_ID` | The connection's client ID in Authy (`mc_…`) |
| `CMS_FILEY_AUDIENCE` | Filey's client ID in Authy |
| `CMS_FILEY_CONNECTION_ID` | The connection's ID in Authy |

The release stops when only some of the variables are set, when the secret is missing, or when drafts or uploads are off. Without the connection the chat is replaced by a short note, and uploading works as before. To stop the access at once, turn the connection off in Authy.

## The Choices story

Use the existing API or MCP operations with entry `the-choices`. The shared `hero-story` template version `v1` admits `/stories/the-choices/` for English and `/da/stories/the-choices/` for Danish. The two locales share stable hero and story slot IDs. The story may reference the bundled `choices-workflow` image variant with its own localized alt text.

Only a current publication changes the hero heading and CTA and the first story section. The language switch, canonical URLs, footer and rest of the story come from the bundled pages. An unavailable or withdrawn publication uses bundled content. A rendered publication returns `X-Cms-Page-Revision` and `Cache-Control: no-store`.

## The guide in Authy

Authy has a page that explains hierarchy, roles, relations, groups, documents and the key vault with one drawing and a short text each. Its content is edited here, on the CMS page [Authy](https://backoffice.mrsoftware.dk/backoffice/?page=authy), and shown at `https://authy.mrsoftware.dk/guide`.

Each part is a `story` entry of its own, from `authy-hierarchy` to `authy-key-vault`, with a picture. They are defined in `cms/authy-guide.mjs`. The texts in the editor are suggestions until a draft is saved. Both languages must be filled in; Authy shows the Danish one.

1. Open a part, choose a picture and check the suggested description of it.
2. Choose **Save draft**.
3. Choose **Publish in Authy**, look at the picture and the text once more, and choose **Publish**. Only a website publisher sees this button. It records an approval and a publication of that exact draft.

The public Worker answers `GET /cms-content/authy-guide/da.json` and `en.json` with the published parts that have a picture. A draft never shows there. Without a publication the list is empty; when the store cannot be read the answer is 503, so Authy can tell the two apart. The answer is public, like everything the website publishes: never put secrets, customer names or real identifiers in a drawing or a text.

Release the public Worker before Backoffice, so a published part has a place to be read from. To take a part away, withdraw its entry with `cms_v1_withdraw` or `POST /api/cms/v1/withdraw`.

## Activation prerequisites

All four switches are off unless the relevant Worker receives the exact string `true`.

| Worker | Setting | Purpose |
| --- | --- | --- |
| Backoffice | `CMS_BACKOFFICE_ENABLED` | Mount private CMS API and MCP |
| Backoffice | `CMS_AUTHORING_ENABLED` | Allow authorized editors to save drafts |
| Backoffice | `CMS_PUBLISH_ENABLED` | Allow authorized publishers to approve, publish, roll back and withdraw |
| Public | `CMS_PUBLIC_ENABLED` | Render approved editorial revisions on the homepage, Workslip product page and Choices story |

1. Confirm D1 capacity within the existing budget. Apply the CMS migration to a dedicated database named `mrsoftware-editorial` in the existing Workers account. Set the shared GitHub repository variable `EDITORIAL_CMS_D1_DATABASE_ID` to that database's UUID. Both protected release environments use this setting for the `EDITORIAL_CMS` binding. [CMS migration](../cms/migrations/0001_editorial_documents.sql)
2. Verify the approved editors can sign in to backoffice through Authy. Set the separate comma-separated `CMS_EDITOR_SUBJECTS` and `CMS_PUBLISHER_SUBJECTS` variables in `mrsoftware-commercial-production` to the approved users' Entra object IDs (their Authy subjects). Configure the encrypted `CMS_CONFIRMATION_KEY` Worker secret on `mrsoftware-commercial` before enabling writes. Its value is 32 random bytes encoded as 64 lowercase hex characters. Release preflight and upload verification use the secret's binding name and type.
3. For the approved rehearsal, set `CMS_BACKOFFICE_ENABLED` and `CMS_AUTHORING_ENABLED` in `mrsoftware-commercial-production` and use the normal owner-approved commercial **update** release first. It verifies the dedicated database and its schema before staging the binding. Keep publishing and public projection off while proving editor authentication, draft and preview. Once backoffice is serving the binding, use the normal website release to stage it with public projection off. The website release requires the same database binding on every serving commercial version. Both releases verify their uploaded CMS settings before shifting traffic. Enabling publication requires the public Worker to be serving the same database. Omitting the database ID and switches leaves both release paths in their default-off mode.
4. Enable public projection and publishing for the approved acceptance window. Submit a Danish heading change as a draft, inspect the English and Danish diff and get the publisher's explicit confirmation. Poll uncached `/da/` and `/` from independent readers. Record the exact `X-Cms-Home-Revision`, matching heading, English copy and elapsed time from the publication receipt to the observed revision. Confirm rollback and verify each reader sees the restored revision. With the public switch off, the bundled copy is served immediately on the active Worker version.

The commercial release credential reads dedicated D1 metadata and runs the schema check. Both release credentials read the peer Worker's active deployments and version bindings. [D1 query API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/) · [Worker version API](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/versions/methods/get/)

The first primary D1 lookup in a fresh session supplies each public projection. CMS-backed HTML uses `no-store` and omits bundled asset validators. If storage is unavailable or the active revision cannot be verified, the Worker serves bundled copy without a CMS revision header. Keep that baseline safe to serve after withdrawal. A fresh read after recovery selects the current revision, including any rollback or withdrawal recorded during a reader's outage. The D1 adapter retains history and receipts in the same atomic document row. Review retention and storage capacity before expanding beyond this small catalogue under the D1 row size limit. [D1 sessions](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

Run `node --test tests/editorial-runtime.test.mjs tests/editorial-home.test.mjs` for the local rehearsal. It uses synthetic signed identities, independent Miniflare Workers and local D1 with the same migration.

### Argos over the production queue (optional)

When `CMS_ARGOS_QUEUE_ENABLED=true` on the **private commercial Worker**,
Live preview uses Argos queue jobs for its translation suggestion. The existing
HTTPS suggestion is unchanged when the queue is off. The queue flow is part of
the existing website integration; it does not add a queue dependency to Boney CMS.

In Live preview choose **Redigér**, open **Sprog til denne side**, and select
any of the 49 target locales. **Gem kladde** records the Danish source and
queues the selected translations. Ready results appear under **Oversættelseskladder**
in the language selector. The picker shares its targets across the homepage
entries and has its own selection for the Workslip page. The preview uses the
editable fields on the exact Danish draft. Repeated results settle only once.
Older sources cannot replace the current translation. Approval and publication
continue through their existing CMS actions.

MCP may include `translationLocales` in the confirmed `cms_v1_draft` call.
`cms_v1_read` exposes available locales, page selection and draft status.

The bilingual suggestion action returns validated field IDs for the caller to
apply with the existing version-checked draft operation. Locale draft jobs
store their results against the Danish text snapshot. Publication remains an
explicit editor workflow.
Start and collect require the ordinary signed MCP confirmation; status only reads
an editor's own job. Queue text is never included in the confirmation preview.

Production sequence:

1. Finish [the Platform root](https://github.com/TBD-APS/platformy/pull/13) and verify
   the actual Functions image and queue round-trip. Give a dedicated Entra CMS
   service principal only the request-sender and result-processor roles defined
   there; Terraform takes its **principal object ID**. The private Worker takes
   that application's **client ID**. Never reuse a deploy identity.
2. Provision the dedicated application's short-expiry credential only through
   the approved identity and secret workflow. Store it as the private commercial
   Worker secret `CMS_ARGOS_CLIENT_SECRET`, never as a public script variable,
   Azure Storage account key, or committed file. Configure `CMS_ARGOS_CLIENT_ID`
   as a non-secret commercial deployment variable. The Worker exchanges the
   credential for an Entra token scoped to Azure Storage and only sends that
   token to the fixed Argos queue endpoint.
3. Apply `0002_editorial_translation_jobs.sql` and `0003_editorial_locale_drafts.sql`
   through the existing private release path before setting the flag. The
   release checks the migrations and secret binding before staging traffic.
   After the commercial Worker serves the scheduled handler, add the
   `* * * * *` Cron Trigger on `mrsoftware-commercial`. The handler dispatches
   bounded batches and collects the translated drafts while the editor is away.
   [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
4. Verify an authenticated Danish and English draft-to-suggestion round trip
   on the serving private Worker. Check a mismatched editor, a stale draft,
   a repeated job, and unchanged public content. If it fails, release again
   with the queue flag off. The previously saved CMS revisions are untouched.

## Platform CMS text pilot (SAS-735)

This is a distinct, disabled-by-default draft path at
`/backoffice/cms/platform/`. Existing v1 editor routes, public HTML, media,
R2/D1 and release controls are unchanged. The website Worker acts as a
same-origin client to the Platform CMS v2 API at `https://api.mrsoftware.dk`;
it verifies a dedicated Authy session and never forwards the legacy access
token, same-origin cookies, or caller-selected destination. Platform is the
authority for live site permissions and `home-page` draft/preview operations.

Enable only after Platform's private Cosmos deployment, live host and exact
Authy/site/catalogue registration have been verified:

- `PLATFORM_CMS_ENABLED=true`
- `PLATFORM_CMS_AUTHY_CLIENT_ID`: dedicated Authy audience, using
  `https://backoffice.mrsoftware.dk/auth/platform-cms/callback`.
- `PLATFORM_CMS_ORGANIZATION_ID`, `PLATFORM_CMS_INSTALLATION_ID`: the
  configured website deployment's verified Authy identifiers.
- `PLATFORM_CMS_CATALOGUE_VERSION`: the approved 64-character catalogue hash
  that belongs to this deployment. This is not a code revision, content
  revision, or credential.

The editor shows the exact site's installation and field catalogue. A stale
tab cannot rebind unsaved text to a new organization, sibling site, or field
catalogue. The pilot stores Danish and English text drafts and previews the
saved revision. It cannot publish; leave the active v1 content and hero media
intact until migration and rollback are proved per installation.
