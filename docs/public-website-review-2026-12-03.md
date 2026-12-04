
# Public website review, 3 December 2026

Scope: company pages in both languages and the public journeys they link to. Production baseline: main d9e0c70. This is a content and navigation review, not a production verification of the business systems behind the site.

## What was checked

- 62 sitemap URLs, plus recovery pages and reachable public destinations. 178 distinct HTTP destinations were checked including files, assets and redirects, excluding Cloudflare-injected challenge endpoints. 90 distinct HTML response URLs were seen, including public demo, package and app entry URLs. Redirects were followed and same-site HTML fragments were compared against the destination document.
- The English and Danish company URLs returned successfully. No broken company-site HTTP target or static anchor was identified. The Greeny app has a client-side #overview link whose behavior is not established by the anonymous HTML check. The Guessy, Greeny and Workslip entry URLs responded; this is not authenticated or end-to-end product evidence.
- The HTTPS, www and /index.html homepage redirects converge on the existing canonical homepage. Invalid URLs returned 404 in both languages. Canonicals and language URLs were preserved in this change. This does not identify which URLs Google has selected in its index.
- Screens and content reviewed by area: homepage and team; contact and request form; all six product pages; demo centre, five read-only snapshots and interactive Workslip/Tradey/Shippy journeys; product packages and pricing destinations; five story pages and the Dansk Auto Logik pilot; integration examples; roadmap, all eight packages, published feature inventory and report exports; research and two downloadable papers; status; security and validation; privacy, data deletion, terms, foodtrader and recovery pages.
- The live scan used GET only. Contact, quote requests, demos and other controls that can submit data use synthetic or intercepted checks in the browser gate. No production form, account or customer record was used. Backoffice pages and authenticated products are outside this review.

## Decisions and fixes

- Lead with customer tasks rather than slogans. Give the same message in headlines, relevant search snippets and the link path to people, products and demos. Add a shared, pre-rendered team link from the company footer, including on mobile and with JavaScript off.
- Explain who helps with the software and who helps customers assess fit. Leave off unconfirmed biographies, photos, titles, testimonials and savings figures. Do not mix the separate Blog/editorial draft into this release.
- Keep Workslip's live status separate from synthetic demos, pilot samples, in-development products and planned workflows. Clarify that a developed roadmap item is not proof of production availability. The 97-feature inventory and its status data are unchanged.
- Improve how demos and examples are described, including the distinction between the Tradey target workflow and what visitors actually try. Do not change product features, prices, lead routing, forms, telemetry, data handling or production release controls.
- Preserve clear existing headings on legal, status and read-only demo screens rather than changing them for uniformity.
