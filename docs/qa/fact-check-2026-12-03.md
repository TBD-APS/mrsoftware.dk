# Public claim review, 3 December 2026 (SAS-573)

Release gate 5 against website base
`45e1ef93b80d222d363f97b35f5a42ff5704fa5e`, including this PR's corrections.
Scope: home, all six product pages, the stories index and four stories, and
integrations (13 English pages), with their generated Danish counterparts.
Visible copy, timelines, accessible figure descriptions, search/social metadata
and related-link descriptions were checked. Repeated claims share one row below.
Navigation labels and invitations to contact us are not performance claims.

This supersedes the unresolved findings in the 20 November review. The previous
report is historical evidence, not proof of the figures or current implementation.
No customer database, private exports, customer quotes or operational identifiers
were copied into this review. Product code and checked-in tests were inspected;
this review does not claim those external product suites were rerun.

## Result and corrections

- **KR-02:** Workslip remains Live; Tradey remains In development · Demo;
  Shippy, Roady and Greeny remain Demo; Producey's warehouse workflow remains
  planned with no working demo. Developed on the roadmap means implemented,
  not live or configured for a customer.
- **KR-03:** Removed the 3-minute and 4.6-day Workslip medians and their charts.
  Neither the previous report nor the current statistics documentation supplies
  the dated query/export, population, measured unit and exact 30-day window.
  A definition of the metric is not evidence for a particular reported value.
  Removed the corresponding story claims. No saving, ROI, invented baseline,
  customer result or extrapolation replaces them.
- Rewrote Shippy's description and story around its implemented purchase-order
  portal. Removed the fictional customs/invoice timeline, live carrier booking
  and email-intake implications. Corrected the shared library attribution to
  the current Boney packages. Current customs and invoicing gaps remain explicit.
- Labelled Tradey's full six-step trade as a target workflow, qualified live
  WhatsApp setup and the planned assistant, and removed the asserted three
  duplicate entries, market-wide “most” claim and AI affordability claim.
  A supplied exchange rate is not described as today's live rate.
- Replaced blanket integration guarantees with interface/scope verification,
  including Twitter metadata. Changed “software we've built” because Producey's
  warehouse domain is planned. Updated the canonical link catalogue and Danish.
- **KR-11:** No numeric price or fee appears in the scoped company/product/story
  copy. Product terms remain To be agreed. Links to the managed pricing entry
  are preserved; their catalogue prices are outside this review's scope.
- **KR-12:** No named customer result, customer quote, identifiable operational
  metric or real email recipient was found. Dansk Auto Logik names a labelled
  synthetic case, not an observed customer result. Sample shipment IDs and
  `.example` email addresses remain visibly fictional.

## Source register

Links pin the reviewed default-branch revision, so future repository changes do
not silently change the evidence for this review.

| ID | Source and what it proves |
| --- | --- |
| W1 | [Workslip six steps](https://github.com/TBD-APS/Workslip/blob/b16b998feb4266d307c84708e5e3f444f10075bf/src/FE/src/features/jobs/components/steps/jobSteps.ts), [job step implementations](https://github.com/TBD-APS/Workslip/tree/b16b998feb4266d307c84708e5e3f444f10075bf/src/FE/src/features/jobs/components/steps): details, installation types, relevant checks, worksheets, completion and attestation. |
| W2 | [Review/rejection/reopening workflow](https://github.com/TBD-APS/Workslip/blob/b16b998feb4266d307c84708e5e3f444f10075bf/Docs/workflows/job-rejection.md), [monthly status chart](https://github.com/TBD-APS/Workslip/blob/b16b998feb4266d307c84708e5e3f444f10075bf/src/FE/src/features/overview/components/AdminPowerBiJobStatusChart.tsx): one persisted job, office decisions, correction routing and overview. |
| W3 | [Statistics definitions](https://github.com/TBD-APS/Workslip/blob/b16b998feb4266d307c84708e5e3f444f10075bf/Docs/SUPERADMIN_STATISTICS.md): supports how active segments are collected, **not** the former numerical medians. Live status is the owner's KR-02 requirement and [registered production profile](https://github.com/TBD-APS/mr-saassy/blob/dba5f188d946443ff6c13ca4e4ef52937d417f38/products/workslip/profile.json). |
| T1 | [Current Tradey runtime](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/README.md), [runtime boundary](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/docs/react-runtime.md), [synthetic trading demo](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/docs/demo-data.md): C#/React application, buyers/products/offers and order drafts; source retirement is not feature parity or production deployment. |
| T2 | [WhatsApp adapter](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/platform/backend/src/Tradey.Api/WhatsAppCoexistenceService.cs), [FX freshness input](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/platform/backend/src/Tradey.Offers/Pricing/FxFreshness.cs): implementation does not prove a live customer account, real-time feed, executed contract or invoice integration. |
| S1 | [Shippy current portal and provider boundary](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/README.md), [server-owned workflow](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/docs/workflow.md): purchase orders, assigned forwarder approval, simulated Opter booking, saved delivery, files/links/messages and authorized views. No real carrier send in the demo. |
| S2 | [Optional invoice lookup](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/docs/economic.md), [Boney JSONCargo adapter](https://github.com/TBD-APS/shippy/blob/9518a32252a8a88b78587f959d0478bd2c1b1711/docs/jsoncargo-tracking.md), [Tradey's shared transport boundary](https://github.com/TBD-APS/tradey/blob/178873cd3452bb5b04c31d3c4f07aa73b66300eb/docs/transport.md): reuse/configuration does not establish a shared product database or live provider activation. |
| R1 | [Roady default-branch README](https://github.com/TBD-APS/roady/blob/fe7aaa8b149223cb03383beb3a11f188bc296a41/README.md), website `demo/roady/index.html` and `tests/ux/auto-logik.pw.mjs`: synthetic transport records, saved stops, observed/planned events and unknown position; website case is read-only. |
| G1 | [Greeny evidence/report/share flow](https://github.com/TBD-APS/greeny/blob/a8498030e72d13b4ff35f67983f34334a04ea1f9/docs/demo-workspace.md), [synthetic shipment result](https://github.com/TBD-APS/greeny/blob/a8498030e72d13b4ff35f67983f34334a04ea1f9/internal/reports/service.go): explicit approval, report/PDF, expiring link, synthetic 15 + 3 = 18 kg example. |
| P1 | [Producey foundation](https://github.com/TBD-APS/producey/blob/b5420259a738f25df0e504d3fb5898e0f69f40ee/README.md), [owner-approved product brief](https://github.com/TBD-APS/producey/blob/b5420259a738f25df0e504d3fb5898e0f69f40ee/docs/producey.md): planned stock, reservations, partial fulfilment, dispatch, audit and optional batch/expiry. No warehouse implementation or demo claimed. |
| F1 | [Platform purpose and versioned boundaries](https://github.com/TBD-APS/mr-saassy/blob/dba5f188d946443ff6c13ca4e4ef52937d417f38/README.md), [Workslip profile](https://github.com/TBD-APS/mr-saassy/blob/dba5f188d946443ff6c13ca4e4ef52937d417f38/products/workslip/profile.json), [Authy email-code boundary](https://github.com/TBD-APS/authy/blob/9422d2fdffdbda967292949286b09a13e83f3fab/README.md). Origin/company positioning comes from owner-reviewed website [PR #168](https://github.com/TBD-APS/mrsoftware.dk/pull/168), not adoption or uptime evidence. |
| D1 | Website `data/links.json`, `js/integration-examples.js`, `tests/ux/demo.pw.mjs`, `tests/commercial-ux/showcase.pw.mjs`, `tests/ux/product-content.pw.mjs`: managed destinations, local illustrative examples, demo boundaries and project-agreed terms. |
| C1 | Owner-reviewed company copy in [PR #168](https://github.com/TBD-APS/mrsoftware.dk/pull/168), this repository's contact, security, validation, status and roadmap pages. Company/process statements are commitments or positioning, not measured customer outcomes. |

## Claim dispositions

“Design” means an explicitly proposed workflow, intended audience or delivery
commitment; it is not evidence of an implemented integration. “Example” means
illustrative, labelled synthetic data, with no customer result claimed.

| Page / claim family | Disposition | Evidence / qualification |
| --- | --- | --- |
| Home hero: connect an order, documents and approval; less chasing | Design | C1; qualitative purpose, no quantified benefit. |
| Home four use cases: Tradey, Shippy, Roady, Producey | Corrected | T1, S1, R1, P1; development/use heading includes the planned product. |
| Home Tradey suppliers/products/buyers/offers and development/demo status | Sourced | T1; synthetic sample food lines, no real order. |
| Home Shippy order/documents/saved status and demo status | Corrected | S1; replaces booking-to-delivery and broad integration implication. |
| Home Roady stops and source-labelled events, Dansk Auto Logik case | Example | R1; synthetic case, no route/live-location/customer performance claim. |
| Home Producey stock/order/pick/pack/dispatch | Design | P1; Planned/In development labels, no demo link. |
| Home Guessy: free two-team survey-answer party game | Sourced / owner terms | [Guessy rules and player screen](https://github.com/TBD-APS/guessy/blob/21d85f27362357e32d583766d9c40d7462ad1a9b/README.md) describe two teams, survey answers and a separately shared board; free-tool positioning is owner-reviewed company terms (C1), not a service-level or customer result. |
| Home shared identity, entitlements, flags, audit and release foundation | Sourced | F1; versioned contracts, separate databases, intended consumption rather than universal migration. |
| Home Workslip origin, live record/documentation/approval workflow | Sourced / owner history | W1–W3, F1; origin wording is owner-reviewed history, not proof all products use Authy in production. |
| Home demo examples, guides, exports and package entry links | Sourced | D1; preserve exact managed destinations; a guide is not a live customer transaction. |
| Home person-to-completed-step video, six seconds, no audio | Sourced | `assets/workflow/workflow.875edf6f0cdb.mp4`: ffprobe 6.12 s, one video stream, no audio. |
| Home ERP/accounting/carrier/customs integration guarantee | Corrected | D1, S2, T2; confirm interfaces and project scope instead of promising all connections exist. |
| Home Workslip 3 min / 4.6 days and October 30-day measurements | Removed | W3 documents collection, not the values/window/population. Historical page and UAT repetitions are not independent measurement sources. |
| Home approach: start with workflow, keep useful systems, try a small workflow | Design | C1; delivery approach, no result guaranteed. |
| Home Aarhus studio and Rasmus, public security/validation/status/roadmap | Owner company statement / sourced links | C1; no customer counts, certifications or uptime percentage. |
| Workslip hero/status and synthetic timeline with six photos/example times | Sourced / example | W1–W3; illustrative times and count are marked demo data, not measured records. |
| Workslip six on-site steps and relevant checks | Sourced | W1; exact Danish step names checked against `JOB_STEPS`. |
| Workslip time/expenses, completion and attestation | Sourced | W1; job worksheets and completion/attestation components. |
| Workslip office approve/reject/reopen and same record | Sourced | W2; persisted lifecycle and correction routing. |
| Workslip monthly approved/rejected/open overview | Sourced | W2; monthly status chart. No numeric counts published. |
| Workslip three use cases, feature cards, integration and quote invitation | Sourced / design | W1–W2, D1; no named case, measured saving or existing external integration promised. |
| Tradey intended food-trader audience, cross-border/currency workflow | Design | T1, C1; intended audience, not market prevalence. |
| Tradey market-wide “most”, three duplicate entries and AI affordability | Corrected | Removed unsupported prevalence/count/cost assertions; state target workflow and agreed project scope/price. |
| Tradey live WhatsApp implication | Corrected | T2; adapter implementation and separate live account/setup approval are stated explicitly. |
| Tradey six core cards: CRM, offers/contracts, orders/invoices, credit/margin, stock/shelf life, access/history | Design / scoped implementation | T1–T2; heading says what is being built, all In development; stock data is for review, not a physical-delivery guarantee; invoices/contract completion need further work. No full parity claim from retired Node source. |
| Tradey bespoke flows/rules/bookkeeping and assistant | Design | T1–T2; explicitly planned assistant, integrations require agreed scope and verification. |
| Tradey WhatsApp, e-invoicing, rate feed and bookkeeping list | Corrected | T2; implemented adapter distinguished from live connections and unimplemented work. |
| Tradey request → draft → review → contract → invoice → books example | Design / example | T1–T2; explicitly target, synthetic, not implemented end-to-end/live; invoice/books absent from demo. |
| Tradey “today's EUR rate” | Corrected | T2; supplied input with source time, not live rate feed. |
| Tradey approval principle; no FX trading, legal/financial advice | Design boundary / sourced pricing input | T2; no speculative/currency execution promised; assistant remains planned. |
| Tradey seven project stages including pilot/live/support | Design | C1; proposed process, not a claim that an actual customer has completed it. |
| Tradey availability, existing systems, chatbot and pricing FAQ | Sourced / design | T1–T2, D1; in development/demo, separate live messaging setup, To be agreed. |
| Shippy intended independent/assigned forwarder audience | Design | S1; portal customer/forwarder roles, no customer adoption claim. |
| Shippy hero and timeline | Corrected | S1; received order → forwarder approval → simulated booking → planned delivery; no Cleared customs or Invoiced step. |
| Shippy “most time is paperwork” and generic three-systems story | Corrected | S1; remove unsourced time/prevalence, describe the portal and saved/unknown status. |
| Shippy review/documents/browser delivery use cases | Example | D1; synthetic website guide, receiver/delivery stays in browser, no live shipment mutation. |
| Shippy bookings, documents, customer/forwarder status and approvals/history cards | Sourced | S1; simulated booking, manual upload/links, authorized saved facts and audited workflow. |
| Shippy customs and invoicing hand-off cards | Corrected | Explicitly not implemented in the demo. Invoice lookup is not invoice hand-off (S2). |
| Shippy six-step scenario | Corrected / example | S1; order → approval → simulated booking → documents → saved milestones → recorded delivery. No carrier contacted. |
| Shippy transport/accounting/customs/email connections | Corrected | S1–S2; simulated Opter, optional read-only invoice lookup, no demonstrated customs/email intake. |
| Shippy shared tracking library and separate data FAQ | Corrected | S2; current canonical Boney packages, no shared product record/data. |
| Shippy availability, system replacement, agreed price and walkthrough FAQ | Sourced / design | S1, D1; demo and project-specific setup, no fixed price. |
| Roady transport/stops/event source, observed/planned example | Sourced / example | R1; labelled synthetic; no customer operational result. |
| Roady no coordinate means no map point; no guessed route/arrival/position | Sourced | R1; current source/read-only website view. Planned handover remains planned. |
| Roady use cases, saved stops/event overview, read-only view and contact | Sourced | R1, D1; known/unknown distinction and exact managed destinations retained. |
| Greeny document → human approval → report/PDF → expiring share link | Sourced | G1; fictional demo, not audited or customer figures; suggestions require approval. |
| Greeny no group CO₂ claim | Sourced boundary | G1; the group electricity demo does not calculate group CO₂. |
| Producey stock/locations/reservations, optional batch/expiry | Design | P1; explicitly planned, not demonstrated by the generic starter. |
| Producey shortages, partial pick/pack, remaining quantities, dispatch/collection/history | Design | P1; planned product brief, no operational warehouse or demo claim. |
| Stories index four workdays/statuses and non-customer/non-saving disclaimer | Sourced / example | W1–W3, T1, S1, C1; Shippy summary corrected to portal scope. |
| The offer: WhatsApp request, draft, review, contract, invoice and books | Design / example | T1–T2; target workflow caveat, separate live integration setup, no named customer or measured saving. |
| The offer: current FX, market prevalence, approval and pilot | Corrected / design | Supplied rate and source time; intended teams; draft approval; proposed pilot, no live-customer assertion. |
| The job: site checklist/photos/time, office status/review, approval | Sourced / example | W1–W2; one persisted record, fictional day. |
| The job: two published Workslip medians | Removed | Same source gap as home; replaced with sourced workflow and no measured-saving assertion. |
| The shipment: order, approval, booking, docs, status and delivery | Corrected / example | S1; synthetic portal workflow, booking simulation and explicit current gaps. |
| The shipment: independent systems and shared tracking core | Corrected | S1–S2; separate product data and optional connections; Boney reuse. |
| The choices: chat/site/shipment and one record | Corrected / design | T1–T2, W1–W2, S1; no Shippy customs/email-intake claim or live Tradey messaging implication. |
| The choices: human approval, planned assistant, no advice/FX trade, bespoke core/pilot | Design | T1–T2, C1; stated product/delivery boundaries, no customer result. |
| The choices: existing-system connections and public accountability | Corrected / sourced links | C1, D1; verify interfaces, no live integration inferred; no former Workslip values. |
| Integrations hero and eight system categories | Corrected / design | D1; project-dependent possible scope, not eight working customer integrations. |
| Integrations Greeny freight mass/distance/factors/result | Example | G1, D1; 1.5 t × 100 km = 150 t·km; × .10 = 15 kg, × .02 = 3 kg, total 18 kg. Sample factors, no actual shipment inventory or audited result. |
| Integrations Greeny electricity review, report and PDF | Sourced demo | G1; separate fictional workspace. |
| Integrations Excel contact selection/import and Outlook ETA/reply | Example | D1; local sample data; selection is not a CRM write; approval sends no email. Friday ETA and fictional recipient belong only to the sample. |
| Integrations map/connect/check process and contact invitation | Design | C1; agree ownership/interface and test scope, not an existing unattended integration guarantee. |
| All scoped metadata, related links, prices and privacy | Corrected / checked | Same readiness and scope in text, social descriptions and DA. No numeric price, named customer result or personal operational measurement. |

## Verification and release boundary

The audit and source links are review material under `docs/`, excluded from
published static assets. Danish is regenerated from the English source and
reviewed translations. Local checks, browser evidence and hosted-CI results are
recorded in the PR. No live enquiry, provider send, customer import, merge or
production release is part of this review. Human review remains release gate 7.

To reintroduce the Workslip numbers, attach a reproducible source with the exact
window, measured unit, eligible population, exclusions, query/version and export
date, together with the existing marketing-data approval. No current public
statement depends on those missing measurements.
