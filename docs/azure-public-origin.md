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

## Minimal public recovery profile

The default Docker profile is now `minimum`. It exposes English, Danish, Swedish, Norwegian Bokmål, German, Finnish and Dutch landing pages, a contact page with a form, the privacy policy, the security page and a health endpoint. English stays at `/`; every other language uses a prefix (`/da/`, `/sv/`, `/nb/`, `/de/`, `/fi/`, `/nl/`). Pricing paths redirect to the local section. Each product has its own page at `/products/<id>/` in every public language. `www.mrsoftware.dk` redirects permanently (308) to the same path and query on `mrsoftware.dk`. Other pages of the former website (demos, stories, cases, roadmap, status and the like) redirect permanently to the product they were about, otherwise to the product list. An unknown address shows a page in the language of the path, with a link to that language's front page; pictures and API calls keep the short `Not found`. The language switch lists every public language with its name and a flag beside the name. The privacy policy is written for this site in `tools/azure-site-copy.mjs` (`privacyCopy`), because the source page describes the former website with its tags, forms, Cloudflare hosting and closed foodtrader desk. Only the Saley section comes from the source page. Review the text whenever this site starts to load a script, set a cookie or take a form. The terms and data deletion pages were only about foodtrader, so their addresses redirect to the privacy policy. Retired demo, dashboard, API and Backoffice paths do not serve an app. The larger historical candidate remains buildable with `--build-arg MR_PUBLIC_PROFILE=candidate` and is not the first production release.

- The CI workflow `azure-public-image.yml` builds an amd64 image, runs it without Azure credentials and retains the exact verified main artifact. It does not publish to a registry or change traffic.
- Deploy the checked digest to a dedicated public Container App in the existing public `motorlive-cae-ks33kz` environment; do not put public ingress in the private CMS environment. Use the existing shared registry with a repository-scoped runtime reader, no administrator password. Use public HTTPS ingress on 8080, a health probe on `/health`, and no storage, secrets or Authy client for this public app.
- Compare `/health` revision with the image receipt and smoke every public language on the Azure hostname before configuring the apex/www certificate and DNS. Keep `MR_PUBLIC_INDEXING=false` until the canonical apex serves the exact reviewed revision over HTTPS. Only requests for `mrsoftware.dk` can then be indexed; the ACA hostname remains noindex.
- Do not restore the retired Cloudflare paths, change Authy or the private CMS, or reopen old Backoffice as part of this deployment.
- Application Insights stays off unless `APPLICATIONINSIGHTS_CONNECTION_STRING` is set on the Container App. The sender uses `cloud_RoleName` from `APPLICATIONINSIGHTS_CLOUD_ROLE_NAME`, otherwise the Container App name, otherwise `ca-mrsoftware-public-prod`. It records page requests, 4xx/5xx, warnings, errors and exceptions, and drops health probes, favicon, robots/sitemap and successful static assets. Query strings, cookies, headers and client addresses are not sent.

### Compressed answers

The server compresses its own answers, because the Container App ingress does not. HTML, CSS, JavaScript, JSON, XML, SVG, Markdown and plain text of 1 KB or more go out as Brotli or gzip, whichever the request's `Accept-Encoding` likes best, and those answers say `Vary: Accept-Encoding`. Pictures, films and fonts are compressed already and are sent as they are. So are the answers from `/mcp` and `/a2a`.

- Each text is compressed the first time someone asks for it and kept in memory under the digest of its content. A newly published CMS text has another digest, so it is never answered with the old copy.
- `HEAD` gives the same headers as `GET`, including the length of the compressed answer.
- No answer holds a secret or repeats what the visitor sent, so compression gives nothing away (the BREACH attack needs both). Look at this again before a page shows either one.

### Contact form

`/contact/`, and the same address under each language's prefix, holds the one form on the site (`tools/azure-contact-page.mjs`, `js/contact.js`). Every contact button leads there, and `?product=shippy` chooses the product. The form's journeys:

| Start | Steps | Result |
| --- | --- | --- |
| A product page | Press the button, fill in name, company and email, press Send | A receipt with a reference. The product is already chosen |
| The front page | Press Contact or Request a Roady demo, then the same | The same |
| Someone who prefers email | Press the address next to the button or in the form | Their own mail program opens |

- The browser posts straight to `https://saley.mrsoftware.dk/api/enquiries`; this site stores nothing and never sees the text. Saley shows it under **Today → New enquiries**. The contract is in `docs/features/website-enquiries.md` in TBD-APS/saley.
- **Release order:** Saley must run with `PUBLIC_ENQUIRIES=true`, as it has since 26 December 2026. Without it every send ends in "We could not confirm that the message arrived" with the email address next to it.
- Saley scales to zero. The form asks it to wake when the visitor enters the first field, says that it is still sending after five seconds and gives up after a minute. The same details keep the same request id, so a retry is never a second enquiry.
- Saley has no Roady or Producey in its own product list, so those go as `other`, with `Product: Roady` first in the message.
- After a confirmed enquiry, and only after Accept, `js/consent.js` tells the three ad companies that a form was sent. Meta gets the event `Lead` with the product's name. LinkedIn gets the conversion "mrsoftware.dk - contact form sent". Google gets the container event `demo_enquiry_submitted`, which starts the Google Ads conversion tag that is already in GTM-NXM5QX56. LinkedIn counts a conversion only when it belongs to an ad set.
- Since 31 December 2026 the question covers two purposes, and a visitor can accept each on its own: **statistics** (Google Analytics) and **ads** (the Meta Pixel, the LinkedIn Insight Tag and Google Ads). Accept takes both, Only necessary neither, and Choose yourself shows two unticked boxes whose first answer then accepts the ticked ones. `js/consent.js` stores `allow`, `statistics`, `marketing` or `necessary` under `mr-software-consent-6`; an earlier Allow was about ads without statistics, so that visitor is asked again, and an earlier no still counts. Cookie settings in the footer opens the question with the choice as it stands.
- The container is told each purpose apart: the three ad consents follow the answer about ads, and `analytics_storage` the answer about statistics. That alone depends on every tag in GTM-NXM5QX56 requiring the right consent, which nothing in this repository can check. So a visitor who accepted one purpose also gets a second, narrower Content-Security-Policy from `js/consent.js` (`locks`), before anything loads: with statistics only, no ad host can load or be reported to, and with ads only, no Google Analytics host. The site's policy lets Analytics report to `*.google-analytics.com`, `analytics.google.com` and `*.analytics.google.com`; the two narrower policies together name exactly its hosts, and `tests/azure-public-origin.test.mjs` holds them to that. A change of answer that the narrower policy would block starts the page again.
- Before this goes live, someone with access must check in Tag Manager that the Google Analytics tag is published and requires `analytics_storage`, that the LinkedIn and Google Ads tags require the ad consents, and which events and retention the Analytics property is set to. The privacy policy says what the tag always reports and what it can report; correct it to what the property actually collects.
- Nothing the visitor wrote goes to an ad tag. Google's tag used to look for contact details on the page by itself and send the email address hashed. On 27 December 2026 "Udvidede konverteringer" and "Udvidede konverteringer for kundeemner" were turned off in the Google Ads account, which stopped it. `gtag('set', 'user_data', {})` in `js/consent.js` stops it as well, whatever the account says. Keep both: the cookie question and the privacy policy do not cover the email address.
- Keep automatic advanced matching off at Meta: it reads email fields on the page.

### Ads in ChatGPT

[OpenAI's Measurement Pixel](https://developers.openai.com/ads/measurement-pixel) is built and **off**. One switch holds all of it: `openAiAds` in `tools/azure-minimum-pages.mjs`. While it is `false`, the cookie question, its storage key, the privacy policy and the Content-Security-Policy are the ones without OpenAI, and `js/consent.js` loads, stores and removes nothing of OpenAI's. The pages mark the question with `data-openai-pixel` when it is on, so the script never runs behind a question that does not name it.

With it on, the pixel belongs to **ads**:

- The question and the policy name OpenAI (`openAiCopy` in `tools/azure-site-copy.mjs`) and the answer is stored under `mr-software-consent-7`. An earlier Allow did not name OpenAI, so that visitor is asked again. An earlier no, or a yes to statistics only, still counts.
- After a yes the page loads OpenAI's script, and only when it is here and the yes still stands is it told of the yes and started. Starting it reports the page's address, without what follows `?`, and the page the visitor came from. An enquiry that Saley has confirmed is reported as `lead_created`, once, without the product or anything the visitor wrote.
- A no switches it off, removes its cookies and its notes in the browser, and starts the page again without it. A page that cannot start again, because the browser keeps no new answer, stays with the pixel switched off. Who says no from the start never meets it: OpenAI's script reports even when it is told of a no.

**Before it is turned on:**

1. Turn **automatic advanced matching** off for the pixel in OpenAI's Ads Manager. It looks for the visitor's email address, phone number and name on the page, and neither the question nor the policy covers that. On 1 January 2027 it was on: `https://bzrcdn.openai.com/pixel-config/v1/6ZwSr3U4EYjiJ3xtDvBmAv.json` answered `"automatic_advanced_matching_enabled":true`. Check that the address answers `false`. The site's policy also keeps the pixel from reading that setting from a page (its host is not in `connect-src`), and the browser console shows the refused request. That is a second lock and not an opt-out at OpenAI: do not rely on it alone, and do not open the host to quiet the console.
2. Decide that two answers are right for cookies both sites share. The pixel sets `__obref`, `__oppref`, `__oppcref` and `__oaiq_consent` on `.mrsoftware.dk`, so `shop.mrsoftware.dk` (`TBD-APS/shoppy`, `docs/mrsoftware-deploy.md`) reads the same ones. Each site asks by itself and keeps its own answer. A no here removes the shared cookies, but it does not stop the shop, whose pixel sets them again if the visitor said yes there, and the other way round.
3. Have someone who answers for our data protection check the policy's facts against our agreement with OpenAI: who receives the data, how long it is kept and where it goes. The Swedish, Norwegian, German, Finnish and Dutch texts have not been read by a native speaker.
4. Try a yes, a no and a withdrawal with OpenAI's real script in Chrome, Safari and Firefox. So far it has only run in Chromium, with every call to OpenAI answered on the same machine. No event has been sent.

**To turn it on**, set `openAiAds` to `true`, change the date in the policy's `lead`, put `openAiContentSecurityPolicy` in `.github/workflows/azure-public-image.yml`, which checks the exact policy, and let the tests that describe today's question expect the new one. `tests/ux/openai-pixel.pw.mjs` and `tests/azure-openai-pixel.test.mjs` already cover it both ways. Release this site before the shop's own switch: this policy is the one that covers the shop.

### Homepage modules and editorial handoff

The Azure homepage composes six modules: `hero`, `products`, `proof` (the existing
Workslip case, with no demo), `demo`, `pricing` and `contact`. The hero opens with
a short title, three bullets and the warehouse photograph already used on the
shipment story. The photograph fills the first screen, and the text stands on a solid
panel at the bottom, so it stays readable on any picture. The titles and bullets around
the pictures stay in the template, so the Platform CMS catalogue remains the same 21
text fields. The team
block is not a CMS module: Rasmus, Mahad and William are named with the roles
already agreed, and no founder video is shown because none has been recorded. It
keeps `#solutions`, `#produkter`, `#results`, `#mini-demo` and `#kontakt` as
bookmark targets. The Roady call to action opens the contact form with Roady
chosen, and shows the email address next to it.
It must not promise a live demo until the direct Roady destination is verified.

### Motion

The front page has one large movement and every page has a few small ones.

- **Follow the parcel** (`#undervejs` and `#fremme`): the picture stays in place while the visitor scrolls, and four
  photographs of the same strapped carton drive in one after another: packed, on the way, on the ramp, handed over.
  It lasts 2.4 screens of scrolling. It is CSS only, with scroll timelines, so it needs no script and never takes over
  the scroll. A browser without scroll timelines shows the four pictures beside or under each other, with the same words.
- **Sections and cards** land as they come into view, and product cards follow the pointer with a soft light.
  `@mr-software/delight` does this, and `js/motion.js` starts it after the page has loaded. Only parts below the first
  screen ever wait, so the first screen is never held back.
- **Pause motion** and the visitor's own reduced-motion setting stop all of it and show the whole page as it stands.

A place for a picture or a film is shown only when a real, approved one exists.
Visitors never see an empty frame or a note about media to come.
`cms/site-media-slots.mjs` lists every place on the front page and the four product
pages, with what it must show. The private CMS preview draws the empty ones, and
"Billeder og film" in the editor lists them all. A picture is still added to the
template together with its file: the editor has no upload yet. When a place is
filled, mark the picture with `mediaMark` and the list counts it.
[The media plan](media-plan.md) says what ties the pictures together.

The checked-in seven-language copy in `tools/azure-homepage-content.json` is the
offline content source. `renderAzureMinimumPages(root, snapshot)` can also
consume the same versioned shape directly; it fails the build on missing locales,
unknown fields or invalid text. A published CMS snapshot that still has only
Danish and English keeps serving those two languages from the snapshot and fills
the other languages from the bundled seed. `data-home-module` and `data-home-field` identify
stable template slots such as `proof.after` in each language; navigation
labels reuse section titles rather than creating duplicate content fields.
Markup, destinations, product IDs and section order stay in the template.

The shared 21-slot registry in `cms/azure-homepage-fields.mjs` is used by the
Platform CMS catalogue exporter and the private editor. Export it with
`node tools/platform-azure-home-catalogue.mjs`. The current legacy catalogue
and the legacy editor view are unchanged until an approved catalogue transition.
The six-section private preview is available only when the exact new field
registry is loaded.

A protected release can run `projectPublishedAzureHome(record, preview,
expectedCatalogue, expectedRevision)` on authoritative CMS reads bound to the
website installation. It verifies the current *published* pointer, catalogue,
document version and both locales, then projects only the approved text. Pass
that result as `homepageSnapshot` to the minimum Azure packager. It must not
receive an editor-supplied response or release a draft. The public image never
receives a CMS credential or raw record. The current build continues using the
bundled fallback until the protected release has an approved CMS revision.


For direct publication, enable `MR_PUBLIC_HOME_ENABLED=true` on the existing
public Azure app with `MR_PUBLIC_HOME_CATALOGUE_VERSION` pinned to the same
reviewed catalogue as Platformy and the CMS browser relay. The app reads
published text only from `https://cms.mrsoftware.dk/api/website/published-home`;
it forwards no headers or credentials from visitors. It validates both
languages and renders only the known slots. A short in-memory cache protects
the private service; an explicitly absent publication falls back to the
bundled page, and transient errors only keep the last published value for a
bounded time. Validate both languages with the `X-MR-Home-Revision` response
header. Never activate the relay and publish switch in advance of the reviewed
catalogue and host rollout.

### Pictures and films from the CMS

Set `MR_PUBLIC_MEDIA_CONTAINER` to the container's own HTTPS address on the
shared storage account, and `MR_PUBLIC_MEDIA_IDENTITY_CLIENT_ID` to the site's
managed identity, which may only read that container. Platformy sets both with
`published_media` in `infra/website-public`. Without them nothing changes.

`tools/azure-public-media.mjs` reads `published.json` at most every ten seconds
and never the draft. A published picture takes the place of the one in the
image, or fills an empty place; `mediaElement` in `cms/site-media-slots.mjs`
draws it here and in the CMS preview. If a refresh fails, the page falls back
to the bundled pictures and file requests fail closed until a successful refresh.

The top of the front page changes between four pictures: its own, and the three
from the story below it (`js/shipment-hero.js`). They follow what is published.
The points on a photo are measured on the bundled one, so a published picture
stands there without them.

The files are served from `/media/<sha256>.<type>`, and only while they are
referenced by at least one published slot. GET, HEAD and partial responses use
no-store. Removal takes effect on each instance at its next list refresh (normally
within ten seconds). Existing downloads, in-flight responses and previously cached
copies cannot be recalled. A film is
sent in parts of at most 4 MB, so a player can start and jump in it. The files
go straight through: the site does not compress them again or hold a whole film.

### Approved MP4 exports

Films are disabled by default. Deployment operators must separately review the exact final silent export, location and metadata removal, visible content, playback, dimensions, duration and intended placement. Never derive approval from the upload, a blob property, the CMS manifest or a browser confirmation. These checks reject unknown bytes and do not sanitize them.

The trusted deployment setting uses semicolon-separated records, with no spaces or trailing delimiter. Each record is `silent-v1:<lowercase SHA-256 hex>:<byte count>:<duration in ms>:<slot>`. Repeat the record for each approved slot. Only home-demo (45 seconds maximum) and tradey-film, producey-film, shippy-film and roady-film (30 seconds maximum) qualify. Limit 24 MiB. Duration and profile are attestations tied to the exact digest. Missing or empty policy permits no film and invalid entries fail configuration.

Keep both catalogues empty until approval. Ship the public reader first and the CMS checks second. Migrate or withdraw unapproved legacy placements, including undo history. Use the same reviewed list on both sides. Revoke on the public reader first and roll all replicas before relying on withdrawal. Copies already downloaded cannot be recalled.

The site's setting is MR_PUBLIC_APPROVED_FILMS. The reader verifies the complete file once by streaming it through SHA-256, then conditions every storage read on that exact strong ETag. An initial range request can therefore take longer. If storage changes the file, the request fails closed and a new verification is required.

## Public company knowledge (v1)

`/.well-known/mrsoftware-public-knowledge.json` is a canonical-host-only GET/HEAD
resource for Danish and English. Its entries are exact public Markdown sections
from the bundled or accepted CMS-published snapshot and public organization
JSON-LD. They include the company, team roles, workflow example, contact, and
actual product features/audience/pricing copy. No unapproved customer, founder
claim, price, opening hour, private draft, customer data or provider call is
introduced. Other languages remain available on the public site, explicitly
unmeasured in this corpus. The route has no query or mutation and is no-store/noindex.

The schema is `mrsoftware-public-knowledge.v1`: entries are ordinal sorted by
locale then stable ID. Each `contentSha256` hashes exact UTF-8 text. Manifest
`revision` hashes the UTF-8 tab-separated locale, id, title, sourceUrl and
contentSha256 lines, joined by LF without a trailing LF. Limits: 128 entries,
512 KiB manifest and 16 KiB per text, 200-character title. English URLs use `/`
and Danish `/da/`; route/anchor allowlists reject foreign or private sources.
A changed section layout or oversize entry fails closed instead of clipping.

A2A uses these same accepted snapshot entries, with extractive ranked token
and alias retrieval, source references, explicit partial/insufficient status
and a no-data response for unsupported/private questions. This is not a
generative model. Existing product-list/contact payloads remain compatible,
and the other site's five locale catalogues are not counted as public knowledge
coverage. Evaluate the 50 reviewed DA/EN queries in
`tests/fixtures/public-knowledge-questions.json`; add negative and evidence tests
when expanding it. The portable two-entry digest fixture is
`tests/fixtures/public-knowledge-contract-v1.json`.
