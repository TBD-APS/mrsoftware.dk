# Editorial heroes

## Route inventory

The English source pages and their generated Danish counterparts use the same media. These are company-site routes from `data/locales/pages.json`.

| Priority | English | Danish | Hero |
| --- | --- | --- | --- |
| 1 | `/` | `/da/` | Loading-bay still, a short film from both workflows and the two existing customer paths |
| 1 | `/products/workslip/` | `/da/products/workslip/` | On-site registration still and film; existing job timeline |
| 1 | `/products/shippy/` | `/da/products/shippy/` | Container handling still and film; existing purchase order timeline |
| 2 | `/products/roady/` | `/da/products/roady/` | Vehicle routing still and film |
| 2 | `/integrations/` | `/da/integrations/` | Warehouse equipment still and film |
| 2 | `/products/tradey/` | `/da/products/tradey/` | Food trading still |
| 2 | `/products/producey/` | `/da/products/producey/` | Production line still |
| 2 | `/products/greeny/` | `/da/products/greeny/` | Energy and emissions still |
| 2 | `/demo/` | `/da/demo/` | Demo setup still; existing walkthrough links |
| 3 | `/stories/` | `/da/stories/` | Work handoff still |
| 3 | `/stories/the-job/` | `/da/stories/the-job/` | Workslip still and existing product screenshots |
| 3 | `/stories/the-shipment/` | `/da/stories/the-shipment/` | Shippy still |
| 3 | `/stories/the-offer/` | `/da/stories/the-offer/` | Tradey still |
| 3 | `/stories/the-choices/` | `/da/stories/the-choices/` | Integrations still |
| 3 | `/cases/dansk-auto-logik/` | `/da/cases/dansk-auto-logik/` | Still with a caption identifying the fictional pilot details |
| 3 | `/research/` | `/da/research/` | Research workbench still |
| 3 | `/roadmap/` | `/da/roadmap/` | Static editorial still |

Contact and its enquiry form, the read-only demo detail views, the roadmap report and exports, status, legal, security, and error pages retain their existing layouts. `/demos/` and `/pricing/` continue to redirect to the independent commercial Worker.

## Changelog

- Added responsive 1120 × 700 and 768 × 576 WebP crops to 17 page pairs. The posters add 15–43 kB to a phone page and 21–73 kB to a desktop page. Each hero loads one image. Existing product workflow timelines and navigation remain in the HTML.
- Added four 3.7–6.1-second, 960 × 540 films to illustrate on-site registration, shipment updates, vehicle routing and data exchange. The player requests the 266–411 kB MP4 after a visitor activates Play. The native player has no audio track or automatic repeat. The poster and localized description are available with reduced motion or JavaScript disabled and remain available if playback fails.
- The optimized files use fingerprinted filenames under `assets/hero/editorial/` and the site's existing Cloudflare static asset binding. The Worker gives successful media requests an immutable cache lifetime and handles single byte ranges for video. The homepage CMS continues to manage its existing heading and CTA fields.
- The homepage now offers a 5.9-second silent edit of the public Workslip and Shippy clips. Its 421 kB download starts when a visitor plays it. The responsive poster remains the initial view.
- The homepage, stories index and Workslip case use the existing reveal observer to animate visible content once. The stories index shows the four illustrated cases in a swipeable rail with keyboard controls and a static layout without JavaScript. The Workslip case keeps its overview in view on larger screens as the three handoffs scroll by. The site uses its native anchor scrolling and respects reduced motion.

- The public menu shows the current page and the current section on Integrationer. Touch presses respond before release, and confirmed requests and sample approvals receive a short highlight. Shippy presents the existing stages as a sticky desktop walkthrough. The demo overview links directly to the Shippy product with a shared-image transition on supported browsers, and the Integrationer poster moves gently with scroll. The motion effects respect reduced motion.
- The homepage presents the four working-day stories in a swipeable image carousel with keyboard controls. The current story title follows the selected image, with a short transition when motion is enabled. The carousel starts loading as it approaches the viewport, reuses the existing WebP crops and preserves the story links without JavaScript. The shipment story keeps its stage navigation in reach on larger screens.

## Verification

- `npm run check:locales` checks that the Danish HTML matches the English source and translation catalogue. `npm test` covers the company site and commercial entry points. The editorial hero journey covers poster requests on desktop and phone, playback with reduced motion, keyboard activation and focus, a playback failure, and the no-JavaScript view. The Worker test checks cache headers and a video range response.
- The **Search visibility** workflow checks the homepage and other audited pages against the project's existing Lighthouse budgets. The [website release workflow](../README.md#deployment) requires Rasmus to merge the PR into `main` and uses the `mrsoftware-production` environment.
- Once the release has passed its production smoke check, it warms the public fingerprinted WebP posters with GET requests on `mrsoftware.dk`. The release receipt records a Cloudflare cache hit, location and byte count for every verified image. This warms the locations reached by the release runner. Cloudflare Workers Static Assets serves these images through its tiered cache at other locations.
- After the approved deployment, verify `/api/version` serves the exact merged revision, both locale homepages and affected product pages resolve their posters, and a film URL returns `206` for `Range: bytes=0-1`. Use the browser to confirm the video request begins on Play and follow the existing app and demo entry links without submitting data.
