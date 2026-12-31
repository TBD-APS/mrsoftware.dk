# Search visibility

The company marketing site is static HTML served by the existing `mrsoftware`
Cloudflare Worker. It is not Jekyll. Authenticated product apps, the private
dashboard, backoffice and development snapshots are outside this SEO scope.

## Search and sharing metadata

`tests/seo.test.mjs` checks the canonical company pages registered in
`data/links.json`: unique titles, descriptions, canonical addresses and explicit
Open Graph/Twitter images. The existing social image is 1200 by 630 pixels.
The generated roadmap report uses its checked-in HTML head template.

The homepage identifies the existing company as `Organization` and `WebSite`,
with `https://mrsoftware.dk/#organization` as the shared publisher ID.
The three product pages describe their visible software as `SoftwareApplication`.
Research lists the two published documents as proposals (`CreativeWork`, Danish),
not completed clinical validation or peer-reviewed results. Breadcrumbs use real
page addresses. No prices, reviews, ratings or external profile URLs are invented.
Software markup without Google's required price/review evidence does not promise
an app rich result. Validate a released page in Google's Rich Results Test.

The company sitemap excludes redirects to the separate commercial demo host.
See [sitemap ownership](sitemap.md). Existing navigation addresses still work.
The owner selected both Danish and international markets. The English homepage
remains at `/`; `/da/` provides a Danish introduction, product status, research and
direct contact. Each has its own canonical and reciprocal `en`, `da` and
`x-default` language alternatives. The selector works without JavaScript and
does not redirect visitors by IP or browser language. Product and research detail
pages remain English and are labelled as such on the Danish page. They do not
claim language alternatives until actual translations exist.

Related links are rendered into public HTML from `data/links.json` using the
existing shared link renderer, so they are available without JavaScript and do
not push the hero down after first paint. Saving through `npm run links` updates
the catalogue, public module and static HTML together. After changing the renderer,
run `npm run build:links`; the tests reject stale static links. No second list of
link destinations is maintained.

## Lighthouse checks

Install with `npm ci`, then run:

```sh
npm run seo:lighthouse
npm run seo:lighthouse -- --baseline-root /absolute/path/to/base-checkout
npm run seo:lighthouse -- --live
```

The pinned Lighthouse CLI audits the English and Danish homepages, Workslip and
Research on mobile and desktop. The local comparison serves base and candidate public assets with
the same loopback test server, browser and Lighthouse version. It is an asset
comparison, not a full Cloudflare deployment comparison. `--live` measures only
the public production origin `https://mrsoftware.dk`, in a fresh browser profile.
No login, private dashboard input, API key or deployment credential is used.
The comparison base omits `/da/` only when that new page did not exist there.
The candidate and production audits always require it. Before release, the live
Danish page is expected to fail because it has not been deployed yet. Incomplete
audits are reported as errors, retained alongside completed scores, and fail the
gate; an incomplete base measurement also fails the comparison.

The candidate budgets are performance at least 85 and accessibility, best
practices and SEO at 100. Performance was 90 until December 2026. Mobile lab
scores for the homepage moved between 88 and 93 on unchanged code, so the gate
failed main at random. Missing categories or browser/runtime errors fail the
check instead of producing a passing score. One lab sample moves by several
points on unchanged code, so a page that misses a budget is measured twice more
and the gate uses the median of the three runs; the stored summary keeps every
sample. The median removes measurement noise; a small change is still not proof
of a performance gain.

The **Search visibility** workflow compares a PR with its base and measures the
current public site separately. Production results are a non-blocking baseline
on PRs because a source change cannot fix the deployed site before release.
Candidate budgets still block the job. Main is checked as source after merge;
that does not prove deployment. A weekly Monday run and manual runs check the
public production site and fail if its budgets are missed.

Scores, FCP, LCP, Speed Index, TBT, CLS, failed audit identifiers, public DOM selectors
and source filenames (without query strings or full URLs) are retained
as selected summaries under `.local/lighthouse*/` and in the Actions artifact.
Raw Lighthouse JSON, request headers, cookies, source snippets and traces are
not persisted or printed. These are lab measurements. They do not establish
field Core Web Vitals, INP, Google indexing, rankings, impressions or traffic.

## Google account setup

Search Console and Business Profile are separate from source-code SEO. Do not
mark either complete without inspecting the actual property/profile and access.

For Search Console, use an owner-approved Google account and add the Domain
property `mrsoftware.dk` at <https://search.google.com/search-console>. Inspect
the existing properties first to avoid duplicates. Verify ownership using the
exact Google-issued DNS TXT record, or Google's existing verified provider flow.
Never replace unrelated DNS records. After verification, submit
`https://mrsoftware.dk/sitemap.xml` in Sitemaps, inspect the homepage, product
pages and Research, and record Google's actual returned indexing status.
Discovery and a sitemap submission do not guarantee indexing.

For Business Profile, first confirm actual in-person customer contact and check
for an existing profile at <https://business.google.com/>. Online-only businesses
are not eligible. A registered address alone does not establish a staffed customer
location. Use only the verified real-world name, contact details, customer-facing
hours and actual address/service area. The owner completes Google's verification;
do not invent hours, reviews, photos, categories or a second location.
The owner confirmed customer visits. Prepare a service-area profile and hide the
address unless customers can actually visit a staffed location. Service areas,
public phone and hours still need the owner's factual input before publication.

Account login/verification and public profile publication remain explicit account
actions; source checks do not prove them. No Ads campaign, paid service, analytics
tracker or new personal-data collection is introduced by this change.

### Business Profile copy for owner review

This is a draft for an eligible business, not a published profile. Keep the real
name **MR Software**. Confirm the primary category in Google's current category
list; **Software company** is the proposed category. Hours, phone, customer-facing
location/service area and ownership are not inferred from a registered address.

Proposed English description (matching the existing website language):

> MR Software develops software for trading, shipping and field service. Workslip keeps job checklists, photos, documentation and office approval together. Tradey, currently in development, is a CRM and ERP designed around food traders' workflows. Shippy's demo brings shipment bookings, documents and status together for freight forwarders. We build around the systems and working practices a business already uses. Public demos make the work easy to explore.

Use original, owner-approved logo/product images. Do not present illustrated
scenes or demo data as photographs of an office, staff, customers or completed
customer work. Do not add opening hours or a customer-facing address until those
facts and Business Profile eligibility are confirmed.

References:

- [Search Console setup](https://developers.google.com/search/docs/monitor-debug/search-console-start)
- [Canonical sitemap URLs](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Organization data](https://developers.google.com/search/docs/appearance/structured-data/organization)
- [Software app rich-result requirements](https://developers.google.com/search/docs/appearance/structured-data/software-app)
- [Business eligibility](https://support.google.com/business/answer/13763036)
- [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview)

## SEO desk in the private company backoffice (SAS-723)

The existing commercial app builds `/backoffice/seo/` behind its existing
private host and Authy sign-in. The website remains the canonical publishing
source and the SEO workflow stays unchanged. Ship through the protected
commercial release, preserving live media/voice settings; do not activate or
remove optional integrations for this route. Verify the signed-in route opens,
the public demo origin returns 404, signed-out access is denied and the Google
counts remain absent before import.

The first slice prioritises four existing Danish canonicals. The suggested
queries are editorial hypotheses, not Search Console query data. Export
`Pages.csv` in English from Search Console's Web Search / Pages view for
exactly 28 complete days and enter the actual closing date. The browser
processes at most 512 KiB, matches exact URLs and keeps nothing after reload.
The file does not carry dates and the user-provided period cannot be verified
from it. An omitted row is unknown, not zero. No upload, cookie, crawler
configuration, new tracking, credential or database is introduced.

A loaded export can be saved as a period with **Gem perioden**. The file stays
in the browser. `POST /api/backoffice/seo/reports` takes the closing date and
the rows of the site's own Danish and English page addresses (at most 100):
clicks, impressions and, when the export states them, click rate and average
position. The server sets the start 27 days before the closing date, refuses a
day that has not ended and any address outside `mrsoftware.dk`, and writes
`page` rows to `seo_search_metrics`. Saving the same period again replaces the
pages the new file holds and keeps the rest, also domain and query rows. Any
signed-in Backoffice account can save. The period is still the one the person
entered; nothing checks it against Google.

Analytics Space then shows **Udvikling pr. side**: every stored period of one
page, oldest first, with the days its text changed on the site through the CMS
(published, put back or taken off). Those days come from the CMS activity
(`docs/editorial-cms.md`), so they reach 50 actions back for each part, need
the CMS read permission and count for every language of the page. The activity
also holds at most the 200 newest actions of the whole website; when it was cut
off after the first stored period began, the table names the day it reaches
back to instead of saying there were no publications. A day inside
a period is marked as such, because that period covers the text both before and
after. The table shows what followed a publication, not that the publication
caused it. Periods that share days are named as overlapping. The API returns
the latest 12 periods.

Next: confirm the actual Domain property and indexing observations, compare
equal completed 28-day periods, then evaluate the read-only Search Console API.
Track qualified requests separately once attribution is approved. For AI search,
record repeatable customer questions, date, service and citation URLs; neither
a sampled answer nor the ability to crawl establishes ranking or traffic.
