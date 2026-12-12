# Storagey example release

The website repository owns the public browser example under the same compiled Astro assets and existing Cloudflare Worker as the other public demos. The primary hostname is `https://storagey.mrsoftware.dk/`. The existing commercial public host can also serve the verified artifact at `https://demos.mrsoftware.dk/storagey/`. The company site and private backoffice keep their current paths and controls. [Commercial release runbook](commercial-release.md)

## What is served

The previous Storagey pilot's React stock summary, batch table, expiry queue and reorder cards were adapted for static rendering at build time. Four precomputed views combine the two synthetic warehouses and the optional fixed receipt. The client displays those views with tab-local memory and no form inputs. Reset returns both warehouses to their published starting state. Reload starts a fresh example. The pilot date remains 12 December 2026. The private .NET/PostgreSQL/Authy prototype is a separate surface.

On the Storagey hostname the Worker handles only GET and HEAD for the page, its CSS, its small script and its icon. It passes only those fixed paths to the existing static asset binding. Other methods receive 405. Other paths receive 404. The response blocks browser connections, forms, workers and frames. The handler does not run commercial code, D1, Authy, provider requests or business actions.

Producey #13 already merged an append-only, organization- and branch-scoped PostgreSQL movement ledger for its own finished goods. Its SKU, lot, expiry and receipt rules belong to Producey. Storagey makes no call into that ledger. Any future user-facing integration needs an agreed owning system and a scoped API or event, with one source of stock writes. [Producey #13](https://github.com/TBD-APS/producey/pull/13)

## Review and reproduce

Use the existing repository toolchain, including the CI-pinned Node version and Chrome. The scoped checks run a bundled production Worker in Miniflare and exercise anonymous Chrome sessions on desktop and a 390 px phone.

```sh
npm ci
npm run build:commercial
node --test tests/storagey-demo.test.mjs
npx playwright test --config playwright.commercial.config.mjs tests/commercial-ux/storagey-demo.pw.mjs
node tools/preview-storagey.mjs --port 3000
```

The preview server serves only Storagey and defaults to loopback. Run the repository's full `npm test` in PR/release CI. Verify separate browsers and reload clear the example receipt. In the portal preview or other temporary review environment use the dedicated preview tool so the synthetic backoffice identity stays private.

## Owner release and domain binding

1. Review the existing Worker bill/plan and account request use. This project has `run_worker_first: true`; traffic invokes Workers and uses the current account's allowance. Proceed as a no-added-cost pilot only if the owner confirms the current plan and included headroom. The Storagey route adds no Worker, Azure host, storage, service call, token, add-on or plan change. [Static asset pricing and limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
2. Rasmus reviews and merges the exact eligible PR into `TBD-APS/mrsoftware.dk/main`. Use the existing **Release owner-merged commercial app** Action from that exact main revision with `release_mode=update`, the Worker’s already-approved media configuration and `voice_mode=preserve`. Keep optional provisioning and extra voice-session inputs false. Abort if preflight would require a new paid capability or wider permissions. The Action must return a verified receipt with the uploaded Worker version at 100% and passing live smoke. Check `https://demos.mrsoftware.dk/storagey/` against the release build before changing the custom domain. [Owner workflow](https://github.com/TBD-APS/mrsoftware.dk/actions/workflows/deploy-commercial.yml)
3. In Cloudflare, inspect existing DNS records, Worker routes, Custom Domains and hostname-scoped Access rules for the exact hostname. After approval Rasmus adds **Custom Domain** `storagey.mrsoftware.dk` to the existing **mrsoftware-commercial** Worker in the **mrsoftware.dk** zone under **Settings → Domains & Routes → Add → Custom Domain**. Cloudflare manages the DNS and certificate for the binding. Preserve the two existing domains, the existing authorization policy and the pinned template. The existing version-upload/traffic workflow is separate from this one-time hostname connection. Do not overwrite a conflicting DNS/binding or bypass auth across the whole Worker. [Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [Cloudflare route permissions](https://developers.cloudflare.com/workers/authorization/workers/)
4. Wait for public A/AAAA resolution and a valid certificate for `storagey.mrsoftware.dk`. Verify anonymous GET and HEAD at `https://storagey.mrsoftware.dk/`, its three same-origin asset dependencies, the CSP, empty cookie jar, and 404 for Storagey-host paths `/backoffice/`, `/api/enquiries` and `/auth/sign-in`. An empty POST to the Storagey root must return 405. Confirm the backoffice's anonymous denial on its own hostname still holds. No requests go to existing commercial write endpoints. In a fresh browser repeat the receipt, isolation and reset checks. Record the domain, DNS/TLS, Worker version/100%-traffic receipt and the matching asset hashes from the exact release artifact. Treat a missing asset, unexpected outbound request or additional edge dependency as a failed verification.
5. Recovery is owner-operated. If the candidate does not serve the verified demo, disable only the new hostname connection and keep the existing commercial hosts. Restore a recorded prior Worker version only through the existing reviewed commercial recovery process, following its rollback and uncertain-outcome procedures. Do not apply a DNS change or traffic retry while a prior operation may still have taken effect.

The public lookup on 12 December 2026 returned no A, AAAA or CNAME answers for `storagey.mrsoftware.dk`. The existing public demo host returned 404 for `/storagey/`. These observations precede the reviewed release.
