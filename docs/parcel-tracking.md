# Parcel tracking on Shippy

The public site and the reader are separate deployment targets. The example order remains self-contained. Deploying the website alone leaves the new feature off. No live carrier has been verified yet.

## Contract

The dedicated page is `/da/products/shippy/track/` in Danish and `/products/shippy/track/` in English. It runs only local application code. It requires the user to confirm they may track this shipment and explicitly submit. Neither the number nor the postcode belongs in a path, query, cookie, storage, analytics, support screenshot or log.

A same-origin browser sends one `POST /tracking/v1/parcel` with `Content-Type: application/json` and `X-MR-Parcel: 1`. The maximum body is 256 bytes. Example with synthetic data only

```json
{"number":"EX123456789ZZ","carrier":"auto","postalCode":"2100","authorized":true}
```

The secret-free host validates the request and forwards only the body and required headers to `POST /v1/parcel` on the internal reader. The reader rechecks the request and invokes one [17TRACK v2.4 on-demand lookup](https://plus.17track.net/docs/api-reference/v2.4/getrealtimetrackinfo). Standard mode uses one quota unit and can use a result cached for three hours. Instant mode requests the carrier directly and uses ten units. Neither mode creates a tracking subscription. No retries, polling or calls from agent tools.

Optional `carrier` defaults to `auto`. The manual choices are `postnord` (PostNord Danmark 4011), `gls` (GLS 100005), `dao` (100148) and `bring` (100423). Recheck [carrier IDs and additional parameters](https://plus.17track.net/docs/guides/reference-data) before activation. A number may be ambiguous. Some services require more evidence than the optional destination postcode. Manual selection requires the returned carrier ID to match. Do not retry other providers automatically.

The version 1 response contains the provider, an optional recognized carrier label, status and chronological events with ISO UTC time, stage, city, country and optional coarse [longitude, latitude]. Raw payloads stay inside the reader. City centres are derived locally, only on an exact match. A scan without a mappable place stays in the timeline and breaks the line. There is no inference of a vehicle, address, future route or position between scans. Unrecognized or missing data yields a generic error, never a demo.

Other products can reuse the reader after explicit onboarding of an approved host origin and quota policy. The only approved browser origin today is `https://mrsoftware.dk`. A header or checkbox alone cannot authenticate a customer. Do not use this anonymous route to read order systems, account registrations or signed delivery evidence.

## Controlled activation

1. [Create a dedicated 17TRACK API account](https://plus.17track.net/docs/guides/quickstart) for public tracking. Verify public display rights, data handling, processor terms, retention, privacy notice and quota with the owner before sending any customer data. Leave automatic purchases off. Do not share an account with subscriptions or webhooks. A lookup of an existing registration can trigger a webhook.
2. Build the reviewed revision with `docker build --platform linux/amd64 --target parcel-reader -f Dockerfile.azure-public -t mrsoftware-parcel-reader .`. Deploy by approved digest to a dedicated `ca-mrsoftware-parcels` app with [internal-only HTTPS ingress](https://learn.microsoft.com/en-us/azure/container-apps/connect-apps) in the website environment, target port 8080, no external route. Restrict callers to approved workloads and configure abuse prevention and a global spend cap before opening public access. Keep request and response bodies out of telemetry. The internal health check is `GET /health`. It never uses quota.
3. **Reader only**. Configure `MR_PARCEL_17TRACK_KEY` using a Key Vault-backed secret reference, `MR_PARCEL_ENABLED=true` and `MR_PARCEL_DAILY_LIMIT` (integer 1–10000 quota units). Keep `MR_PARCEL_INSTANT` unset for standard mode. Only set it to `true` with approval for the ten-unit cost. The browser cannot select this setting. Limits of three calls per second, five per minute, three in flight and the rolling 24-hour budget are per process. Restarts clear counters and replicas multiply them. Use a single replica during the pilot and cap spend at the account. Enforce per-client limits at the edge.
4. **Public app**. Keep the existing owner merge, image and environment checks. Do not attach any provider secret to this app. Set `MR_PARCEL_READER_ORIGIN` to the exact HTTPS internal app origin without a trailing slash (`https://ca-mrsoftware-parcels.internal.<environment>.<region>.azurecontainerapps.io`). Verify the image revision, reader health and both apps' network policies. Only then enable `MR_PARCEL_ENABLED=true` on the site, initially behind a pilot access rule. Check that the Shippy link appears, the form has no third-party requests, GET on the lookup is refused and both responses are private and non-cacheable.
5. Check one authorized test shipment per carrier against the carrier's own tracking view. Verify carrier, latest status, timestamps, order of scans, coarse map and any missing location. Use one explicit lookup per shipment. Check actual quota consumed. Record only carrier, pass/fail, time and deployment revision. Do not put identifiers or returned details in a ticket. Remove pilot restrictions only once the owner has accepted coverage and cost.
6. Disable the public flag and roll the public revision to remove both the link and lookup route. Confirm both paths answer 404. Stop the reader and revoke its credential if necessary. This leaves the independent example unchanged.

## Reproduction

Run `node --test tests/parcel-reader.test.mjs tests/azure-public-origin.test.mjs` and `npx playwright test parcel.pw order-map.pw`. Tests use an injected provider fixture and run both servers locally. They never use a real number or key.

The local chart comes from Mappy revision `617a88e6c7e04fb236aaebc89c2823b9fef8871f`, exported by `node parcel-map/export.mjs <target>`. Copy the two JS files together to `js/mappy/` and the sheets to `css/mappy-checkpoints.css` and `css/mappy-order.css`. The existing order sheet is identical. Keep the Natural Earth and GeoNames credits. The Danish supplement uses 405 additional names from the [cities1000 extract](https://github.com/lutangar/cities.json/blob/16010a13ce8d15721c67ecefcda50ca7589eebec/cities.json), selected for unique names and rounded to two decimals ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). SHA-256 digests

```text
c65319d2ed7a94abceac6ccb980761c5f461223543c5ed9fe97fddef324c751f  css/mappy-checkpoints.css
27c5958b350606a1c699ed4d858067d20d844ebff1d088e9fc2569fe0e88716e  css/mappy-order.css
f0bc3b9f62a9807330d05113a9aa7a60718fecf00bbe84aa1986a10778469e30  js/mappy/checkpoints.js
bfadc4dc412d46886e709e7c6002db0f74601fbedf34109015026f10e99b6362  js/mappy/earth.js
```
