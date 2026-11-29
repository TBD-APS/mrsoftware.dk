UI changes keep `npm run ux-gate` green; a new screen gets a journey.
Cross-page links use `data/links.json`. The editor is `LinkEditor` from `@mr-software/product-ui/links`, copied into `backoffice/linking-react.js` because this site does not install that package. Run it with `npm run links`. Do not hand-write a second list. The backoffice journey is `tests/backoffice/editor.pw.mjs`. Public pages keep the static list and do not load React.
The development iframe is shown only on dashboard.mrsoftware.dk. Serve its private
snapshot through the Worker after verifying Cloudflare Access. Never commit task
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
points and its separate Backoffice content features. Preserve YouTube,
newsletter, the existing public demo destinations and their access boundaries
when moving Sales. Replace only legacy Sales navigation after the new private
destination is verified; do not redirect the whole Backoffice or drop storage.

## Production completion

When a feature passes the relevant production checks, deploy it through the approved product release path and verify the exact serving revision and risk-appropriate runtime smoke. Report merge, deployment and runtime verification separately. Stop for a concrete blocker and state exactly what is missing. Keep project-specific permissions and release approvals; this guidance grants no access.

Use the [website delivery runbook](README.md#deployment). Keep the existing owner-merge/production environment controls and the separation between the public site, private dashboard and commercial app.
