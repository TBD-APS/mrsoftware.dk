# Product walkthroughs and offline document answers

## Decision and rollout

Use one public catalogue, one stable URL per product, and two distinct entries:
**Try in browser** opens a hosted scenario; **Download** opens a versioned offline
bundle that starts on loopback. PWA install remains a separate convenience, not
evidence of an independently downloadable or offline-first app.

| Stage | Scope | Gate |
| --- | --- | --- |
| Pilot | Tradey / OFFER-1048, Shippy / SHP-2048, Producey / RCV-1042 and Roady / EXC-1042. Workslip remains browser-only for this pilot. | Fresh profile, interactive workflow and reset, offline PDF extraction, exact page citation, isolation and abstention |
| Standardize | Promote the package contract to Boney and use Shoppy as the first new adopter | Rebuild from clean checkout; match the same scenario version online and offline; no customer identity, payments, stock writes or email |
| Expand | Inventory customer-facing apps and assign one meaningful scenario per owner, one at a time | No catalogue entry without a working browser journey; no download badge without a successful native smoke and release checksum |
| Local RAG | Add an optional local generation bundle, separate from the small CPU-only core | Pin the exact licensed model, context limit and runtime, state RAM/disk needs, refuse unsupported evidence and never fall back to cloud |

Browser scenarios may use dedicated local/sample state or an isolated demo backend
with reset and no production credentials. Translate the workflow, not an entire
production installation. For apps whose main job depends on an external
provider, simulate the operation and explain what is simulated to the visitor.

The promoted contract should contain product ID, scenario route and version,
capability level (`browser`, `offline-extractive`, `offline-generative`),
OS/architecture, optional model/corpus versions, binary size and SHA-256,
and verification status. Keep display links derived from this data. Do not copy
auth, production clients or application settings out of deployed systems.

## Pilot implementation

The package copies only the shipped scenario entry points and their known
dependency graph from the public build. It adds a local landing page and local
PDF.js assets from the pinned npm release. A dependency-free launcher serves
that asset set on `127.0.0.1:4189`; it provides no API, accepts no uploads, and
has no cloud provider client. Its native executable runs with no admin rights.
The two new browser examples are built by the existing demo site. They use fictional data and no real product APIs or customer data. Existing hosted URLs, including Workslip, are unchanged. Publishing remains subject to the normal production release path.

The browser extracts pages locally and indexes text per product. The core
retriever shows an exact excerpt with filename and page, or says no passage
matched. It is lexical and extractive, not an LLM and not full generative RAG.
Only text is persisted; deleting a PDF removes its extracted text from the
app's index in this browser profile. This is not a secure data-erasure promise.
No OCR or protected PDFs in v0.1.

## Build and verification

On Linux with pinned CI Node, a verified Go toolchain and Info-ZIP:

```sh
npm ci
npm run build:commercial
node tools/build-offline-demo.mjs .local/offline-demo linux-x64,windows-x64
(cd .local/offline-demo && sha256sum -c SHA256SUMS.txt)
unzip .local/offline-demo/mr-offline-0.2.0-linux-x64.zip -d .local/offline-smoke
OFFLINE_DEMO_BINARY="$PWD/.local/offline-smoke/Start-MR-Offline" \
  npx playwright test -c playwright.offline.config.mjs
```

On Windows, the packager uses the built-in tar.exe to create the ZIP. A native
smoke can run against the .exe with Edge set as UX_CHROME.

Omit the target list to compile macOS arm64/x64 too. Cross-compiling is not
native smoke. Until the Windows and macOS binaries are signed/notarized and
verified on their actual OS, distribute only as an internal preview. Before
publishing links in the browser catalogue, verify native launch on every linked
platform, its exact checksum, bundle/license contents, and that no legacy URL is
redirected. The packaged browser test starts a new native launcher, blocks
external requests, checks no attempted requests outside loopback, and restarts
the launcher on the same origin. It tests a newly created two-page document,
a source-free question, deletion, and cross-product isolation.
