# Private MR Software quote-shop CMS (SAS-737)

This is the browser relay matching Shoppy's independent quote-text catalogue and
Platformy's quote-only reviewed installation. No quote identity is shipped in this
repository. The existing public shop and HER NORDIC and corporate editors remain
unchanged.

The separately packaged Shoppy bundle has the `data-quote-cms-bundle="text-v1"`
marker and its own asset manifest. Only the exact reviewed quote host may serve
it. The existing Azure origin and Authy session adapter are reused; the cookie
and API prefixes are separate. A current whole-organization employee/admin grant
and the exact owner subject are both necessary. The Platform service must authorize
the same installation/document on every operation. This relay permits only open,
save draft and preview. No publication, translation, media, module, public
projection or other storefront/client credentials are admitted.

A preview reads the existing public quote catalogue using a fixed credentialless
GET without redirects; only validated quote-only, zero-amount product rows reach
the editor. It cannot change prices, products, quotes, checkout or purchase.
If the catalogue is unavailable, the text can still be saved; no invented
preview is returned.

## Separate rollout prerequisite

Review and register the actual Authy CMS browser client, organization, installation,
owner and exact host in both this server-side registry and Platformy's reviewed shop
registry. There must be no legacy storefront credential. A separately reviewed
short deployment key (2–12 characters, unique among the shops) selects the
private backend name without changing the quote site's immutable document or
field IDs. The test-only deployment key is not a provisioned resource, and no
quote registry entry is shipped. Obtain a reviewed private
backend hostname and SHA-256 pin, the exact approved Shoppy bundle/source digest
and Platform catalogue revision. Configure a separate protected browser release
using that verified artifact, DNS/TLS and the separate private backend. Review
and install the catalogue through Platformy's scoped quote installer and verify
the actual owner session and draft/preview before success is claimed. None of
that is done by these source changes. The public storefront always retains its
bundled copy until a separately approved and reviewed publication contract exists.
