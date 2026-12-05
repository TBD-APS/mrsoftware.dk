# Website editorial CMS

The public Worker `mrsoftware` renders approved website content on `/` and `/da/`. The `mrsoftware-commercial` Worker authenticates private editorial requests on `https://backoffice.mrsoftware.dk`. The configured scope is `website / mr-software / company`, with the `home-hero` and `workslip-case` entries. Media needs an approved public variant and a template slot. Other entries in `data/locales/pages.json` use Git-managed content. The existing D1 bindings belong to ElevenLabs and sales. The CMS requires a dedicated `EDITORIAL_CMS` binding shared by these two Workers. [Boney CMS v1](https://github.com/TBD-APS/boney/tree/c6bd02ed50778952f29497a2cc6f430d69d8aab5/contracts/cms/v1)

## Private operations

POST the Boney v1 arguments to `/api/cms/v1/{operation}` or call `cms_v1_{operation}` over stateless Streamable HTTP at `/mcp/cms`. Use the existing backoffice Cloudflare Access identity. The Worker verifies the issuer, audience, signature and person from `Cf-Access-Jwt-Assertion` on each request and maps that person's `sub` to explicit CMS roles. Browser API calls use `X-Requested-With: MRSoftware` from the same origin. The Worker returns private responses with `no-store`. [MCP HTTP transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

Editors can save a draft and use `preview` to inspect the exact revision and its localized diff. Publishers can approve and activate an exact revision, roll back to a previous publication, or withdraw the current one. Both roles can read and preview. Each write requires its own idempotency key and expected document version.

Every MCP write and every publisher API operation takes two requests. Submit the operation arguments to obtain `status: "confirmation_required"`, a localized `preview`, `confirmationToken` and `expiresAt`. The client shows the preview and asks the signed-in person to confirm. Submit the same change arguments plus the returned token and a client-generated `idempotencyKey` to commit. The token expires after ten minutes and binds the actor, transport, operation and exact change arguments. A fresh permission and feature check and a D1 version check govern the commit. Retry with the same token and key after a lost response. After expiry, inspect `read` or request the same operation with the exact key and arguments to recover an already committed receipt. Drafts through the API save with the regular v1 arguments. A future CMS UI can use these same operations. The existing Vite CTA editor operates on checked-in files.

## Activation prerequisites

All four switches are off unless the relevant Worker receives the exact string `true`.

| Worker | Setting | Purpose |
| --- | --- | --- |
| Backoffice | `CMS_BACKOFFICE_ENABLED` | Mount private CMS API and MCP |
| Backoffice | `CMS_AUTHORING_ENABLED` | Allow authorized editors to save drafts |
| Backoffice | `CMS_PUBLISH_ENABLED` | Allow authorized publishers to approve, publish, roll back and withdraw |
| Public | `CMS_PUBLIC_ENABLED` | Read editorial projections for the two homepages |

1. Confirm the owner-approved D1 quota and expected primary query volume within the existing budget. Allocate one dedicated website editorial database. Apply the CMS migration to that database and verify the same database ID is configured as `EDITORIAL_CMS` on both Workers. [CMS migration](../cms/migrations/0001_editorial_documents.sql)
2. Verify that the existing backoffice Access application covers both paths and forwards its person JWT. Confirm exact existing users' Access subjects for `CMS_EDITOR_SUBJECTS` and `CMS_PUBLISHER_SUBJECTS`, each a separate comma-separated list. Test each role and an existing Access user with neither role. Configure a 32-byte random `CMS_CONFIRMATION_KEY` as a protected backoffice secret encoded as 64 lowercase hex characters, consistent across its serving versions.
3. Carry these bindings and selected switches through the reviewed website and commercial release inputs. The commercial release preflight currently expects the sales binding and constructs its own vars. Add explicit CMS validation and configuration to that release path during authorized activation. Use the existing version checks and owner-approved release workflows for both Workers. Leave publishing and the public projection off while proving editor authentication, draft and preview in the approved rehearsal.
4. Enable public projection and publishing for the approved acceptance window. Submit a Danish heading change as a draft, inspect the English and Danish diff and get the publisher's explicit confirmation. Poll uncached `/da/` and `/` from independent readers. Record the exact `X-Cms-Home-Revision`, matching heading, English copy and elapsed time from the publication receipt to the observed revision. Confirm rollback and verify each reader sees the restored revision. With the public switch off, the bundled copy is served immediately on the active Worker version.

The first primary D1 lookup in a fresh session supplies each public projection. CMS-backed HTML uses `no-store` and omits bundled asset validators. If storage is unavailable or the active revision cannot be verified, the Worker serves bundled copy without a CMS revision header. Keep that baseline safe to serve after withdrawal. A fresh read after recovery selects the current revision, including any rollback or withdrawal recorded during a reader's outage. The D1 adapter retains history and receipts in the same atomic document row. Review retention and storage capacity before expanding beyond this small catalogue under the D1 row size limit. [D1 sessions](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

Run `node --test tests/editorial-runtime.test.mjs tests/editorial-home.test.mjs` for the local rehearsal. It uses synthetic signed identities, independent Miniflare Workers and local D1 with the same migration.
