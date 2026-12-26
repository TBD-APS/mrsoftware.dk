UI changes keep `npm run test:browser` green.
Backoffice fields are click-to-edit: a quiet label over the value as plain text, never a visible box. Build them with `inlineField` or `formField` (`commercial/src/scripts/inline-field.mjs`, `sales/dom.mjs`); `backoffice.css` styles every other input the same way.
Public pages take their button colours and hover line from `@mr-software/whitelabel` (`vendor/whitelabel`). `css/whitelabel.css` and `js/whitelabel/` are exact served copies. `css/site.css` keeps only the first-paint slice, because importing the whole sheet holds the hero and drops the mobile score of the measured product page under 90. `js/site.js` loads the rest after the page and installs the hover line on every page, in the page's language (`<html lang>`), but not on links, tabs and menu openers. Pages preload `css/brand-tokens.css` so that import does not wait behind `site.css`. Change the package version, then run `node tools/whitelabel.mjs --write`. The brand paint for the look lives in `css/site.css` and outranks the package sheet. A public page's `<html>` carries `data-mr-theme="white" data-mr-buttons="kinds"`; menu and media controls take `data-mr-button="plain"`, outlined buttons `data-variant="outline"`.
The minimum front pages (`/`, `/da/`, `/sv/`, `/nb/`, `/de/`, `/fi/` and `/nl/`) offer read-only tools to an AI agent in the visitor's browser (WebMCP): `list_products`, `get_product` and `get_contact` in `js/agent-tools.js`, which read what the page shows. They import `js/webmcp/index.js`, an exact served copy of `@mr-software/webmcp` (`vendor/webmcp`); change the package version, then run `node tools/webmcp.mjs --write`. Every minimum page also loads `js/consent.js`, the consent banner. It loads the Meta Pixel (ID `1581741323220105`) only after the visitor chooses Allow, and the footer's Cookie settings withdraw that consent. The Pixel reports page views, `ViewContent` with the product's name on a product page (`data-product` on `<main>`), `Contact` on a click on the email address next to a contact button or in the form (`data-email`), never on the addresses in the privacy policy, and `Lead` with the chosen product's name after Saley has confirmed the contact form. Nothing a visitor writes goes to an ad tag. Reporting anything more needs new text in the banner and the privacy policy, and a new storage key in `js/consent.js`, so earlier visitors are asked again. The site's Content-Security-Policy (`minimumContentSecurityPolicy` in `tools/azure-public-origin.mjs`) lets in only the Pixel's `connect.facebook.net` script and its reports to `www.facebook.com`. The contact pages also load `js/contact.js`, the form that posts to Saley (`docs/azure-public-origin.md`, Contact form). It holds its messages in every public language. No other public page loads a script, and the privacy policy in `tools/azure-site-copy.mjs` says so: change that text before any other page loads one, or before the banner loads anything else.
Each product has a page per language at `/products/<id>/`, `/da/products/<id>/`, `/sv/products/<id>/`, `/nb/products/<id>/`, `/de/products/<id>/`, `/fi/products/<id>/` and `/nl/products/<id>/` (`tools/azure-product-pages.mjs`). Its summary and price text come from the homepage content; the rest was checked against the product's code. State only what a customer can use today, keep the product pages focused on what the products do, and never add a customer, price or rating the owner has not approved. The page, its Markdown copy, the sitemap, the WebMCP, MCP and A2A links and the agent skill use the same address, and the homepage keeps the `#tradey`-style anchors.
Every indexed page carries its own description, Open Graph tags and JSON-LD, written by the server (`page` in `tools/azure-minimum-pages.mjs`). JSON-LD states only what the public pages show; it is data, not a script, so the CSP and the privacy policy do not change. `www.mrsoftware.dk` answers every address with a 308 to the same path and query on `mrsoftware.dk`; other hosts stay noindex.
The same front pages answer as Markdown to a request whose `Accept` prefers `text/markdown` (and at `/index.md`, `/da/index.md`, `/sv/index.md`, `/nb/index.md`, `/de/index.md`, `/fi/index.md` and `/nl/index.md`). `tools/azure-minimum-pages.mjs` renders the Markdown from the same content as the HTML, including CMS-published text, so a text change reaches both. The HTML pages send `Vary: Accept` and a `Link` header naming the Markdown copy; Markdown is never indexed.
`whatsappNumber` in `tools/azure-minimum-pages.mjs` turns WhatsApp on for the whole site: the button beside the form button on every front page, where the hero then leads to both, their Markdown copies, the WebMCP, MCP and A2A contact answers, the agent skill and the WhatsApp text in the privacy policy. Empty means none of them. Set only the company's own Danish number, never Meta's +1 555 number or foodtrader's, and move the date in every privacy lead in the same change.
The site's colours, fonts, type sizes, spacing and corners come from `design-tokens/`, which the FigCraft file "MR Software websites" holds as variables. Change a token, not the CSS value, then run `npm run tokens:build`; `npm run tokens:pull -- --from <file>` reads changes made in FigCraft. See `docs/design-tokens.md`.
Cross-page links use `data/links.json`. The editor is `LinkEditor` from `@mr-software/product-ui/links`, copied into `backoffice/linking-react.js` because this site does not install that package. Run it with `npm run links`. Do not hand-write a second list. The backoffice journey is `tests/backoffice/editor.pw.mjs`. Public pages keep the static list and do not load React.
`robots.txt` on mrsoftware.dk carries the owner's content signals, updated on 2026-12-20 to allow Cloudflare AI Search. Both the public origin and agent skill use `publicContentSignal` in `tools/azure-minimum-pages.mjs` (`search=yes, ai-input=yes, ai-train=no`). Change them only when he decides to.
`/.well-known/agent-skills/index.json` lists one agent skill, `mr-software` (Agent Skills Discovery v0.2.0). `tools/azure-minimum-pages.mjs` writes the skill and its digest from the same product list and contact address as the pages; review the skill text when the products, the contact address or the content signals change. These two files are the only addresses under a dot path that the public origin serves.
`https://mrsoftware.dk/mcp` is a read-only MCP server (`tools/azure-mcp.mjs`, stateless, plain JSON, 2025-03-26 to 2026-07-28). Its three tools return what the WebMCP tools in `js/agent-tools.js` read from the page, from the same homepage content. `/mcp/server-card` and `/.well-known/ai-catalog.json` point agents at it. Keep the tools read-only and the two tool sets in step.
`https://mrsoftware.dk/a2a` is an A2A 1.0 agent (`tools/azure-a2a.mjs`, JSON-RPC, no tasks, no streaming). It reads a message only to pick the language and the topic, answers from the same content as the MCP tools and keeps nothing. Its card is `/.well-known/agent-card.json`; `/.well-known/ai-catalog.json` lists it and the MCP server. The privacy policy names both addresses; change it when either one starts to keep or send anything.
`/.well-known/api-catalog` (RFC 9727) lists `/mcp` and `/a2a` with their description, the agent skill as documentation and `/health` as status. `tools/package-azure-public.mjs` writes it and the AI Catalog; the HTML front pages link to both in the `Link` header. Add an endpoint to both catalogs, and every address they name must answer.
The development iframe is shown only on dashboard.mrsoftware.dk. Serve its private
snapshot through the Worker after verifying the Authy sign-in. Never commit task
or graph snapshots or include them in public static assets. Preserve the company
homepage on other hostnames. No ChatGPT sign-in is required for dashboard views.

## Sales ownership and transition

[TBD-APS/saley](https://github.com/TBD-APS/saley) owns new work on the
private sales workspace, including research, customers, opportunities, quotes,
campaigns and sales voice. Do not add a parallel implementation here. Until
[SAS-684](https://linear.app/workslip/issue/SAS-684) has a verified production
cutover, retain the legacy sales paths and data; limit changes to continuity,
security or explicit migration work. Do not activate the legacy voice pilot.

This repository still owns the company site, its public demo/pricing entry
points and the Backoffice newsletter. [Filey](https://github.com/TBD-APS/filey)
owns new work on the editorial YouTube workflow; Boney remains the shared
YouTube integration. Keep legacy YouTube available until Filey has equivalent
private access, draft handling and a verified handoff and data move. Track that
move separately in [SAS-632](https://linear.app/workslip/issue/SAS-632).

Preserve the existing public demo destinations, newsletter and access
boundaries. Replace legacy Sales and YouTube navigation only after their
respective destinations are verified; do not redirect the whole Backoffice or
drop storage.

## Production completion

When a feature passes the relevant production checks, deploy it through the approved product release path and verify the exact serving revision and risk-appropriate runtime smoke. Report merge, deployment and runtime verification separately. Stop for a concrete blocker and state exactly what is missing. Keep project-specific permissions and release approvals; this guidance grants no access.

Use the [website delivery runbook](README.md#deployment). Keep the existing owner-merge/production environment controls and the separation between the public site, private dashboard and commercial app.

## CI/CD

- Retry failed jobs with `gh run rerun <run-id> --failed` when the revision, inputs and successful evidence are reusable. Use a fresh run for a changed revision or inputs. Keep required downstream validation, approvals and artifact provenance.
- Run the checks affected by the verified change and its dependencies. Use the full applicable set when impact is uncertain. Cancel obsolete automatic PR validation where it is safe to replace.
- Build the product with the pinned Boney packages it consumes. For a pinned source integration, verify the revision and build the referenced projects. Keep required check names and the approved release path.
