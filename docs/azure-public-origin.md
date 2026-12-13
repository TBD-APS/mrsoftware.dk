# Native Azure public-site candidate

The public website remains on its current host until a replacement is verified. This candidate packages the existing Danish and English website (including the eight homepage product cards) into a normal Node container. It does not import a Worker runtime or use a Worker proxy. It deliberately serves only a staged, no-index public candidate, not an authenticated app or a replacement for the complete public website routing.

```sh
# Never pack the checkout in place; the bundle destination must be a new directory.
node --test tests/azure-public-origin.test.mjs
docker build -f Dockerfile.azure-public -t mrsoftware-public-azure .
docker run --rm -p 127.0.0.1:8080:8080 mrsoftware-public-azure
```

The generated bundle admits only enumerated public assets. Health, static EN/DA pages, the approved demo/pricing redirects, product card destinations and the public quote entry are testable. It does not publish private dashboard snapshots, source trees, Backoffice or CMS. It must not be put behind the production host until the existing application contracts below have their own acceptance receipts:

- Reconcile current public CMS home/asset overrides with the published, approved source before cutover. No private revisions or snapshots are packaged.
- Keep the separate private dashboard and commercial app on their current hosts while their own Azure paths are prepared. Do not disable or move their DNS or data as a side effect of a public-origin test.
- Verify public mobility feeds, signed ElevenLabs delivery, public version endpoints and generated roadmap-download links. Do not turn a missing route into a silent production cutover.
- Review an immutable image, the existing Azure environment, scoped registry pull rights, TLS, DNS and rollback separately under the owner release controls. This change contains no automatic release or live hostname binding. Do not merge homepage PR #331 into a path that would publish a new Worker.
