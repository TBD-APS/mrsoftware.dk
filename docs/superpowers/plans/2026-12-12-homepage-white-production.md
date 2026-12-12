# Homepage White Production Finish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every homepage-owned surface pure white in English and Danish while preserving content, interactions, illustrations and truthful product availability.

**Architecture:** Keep the shared brand palette and all subpages unchanged. Add high-specificity, `body.home`-scoped surface rules in the existing stylesheets, give the supply-chain story a light homepage token set, update the browser theme colour and regenerate Danish output through the existing locale build.

**Tech Stack:** Static HTML, CSS custom properties, Playwright, Node.js locale generation.

## Global Constraints

- Only `/` and `/da/` change visually; subpages keep the shared brand palette.
- All direct `main > section` backgrounds, body, sticky header and footer compute to `rgb(255, 255, 255)`.
- Dark maps, videos and product illustrations remain content and are not recoloured.
- Preserve whitelabel button colours and the hover line from `@mr-software/whitelabel`.
- Preserve all routes, CMS fields, interactions, localisation, accessibility and reduced-motion behaviour.
- Do not change Preview or In development statuses to Live.
- Do not edit `da/index.html` directly; run `npm run build:locales`.
- Keep `npm run ux-gate` green and preserve the existing homepage journeys.

---

### Task 1: White homepage surfaces and production metadata

**Files:**
- Modify: `tests/ux/homepage.pw.mjs:171-242`
- Modify: `css/site.css` (append a focused homepage surface block)
- Modify: `css/supply-chain-story.css` (append homepage light tokens)
- Modify: `index.html:11`
- Generate: `da/index.html`
- Modify: `docs/superpowers/specs/2026-12-12-homepage-white-production-design.md` only if verification reveals a design correction

**Interfaces:**
- Consumes: existing `body.home`, `.supply-chain-story`, `.story-*` and homepage section markup.
- Produces: computed white homepage surfaces, readable light supply-chain controls and `<meta name="theme-color" content="#ffffff">` in both locales. No JavaScript or public API changes.

- [ ] **Step 1: Write the failing computed-style checks**

Replace the old off-white expectations in `tests/ux/homepage.pw.mjs` with white expectations and extend the returned `tokens` object with these exact fields:

```js
headerBackground: getComputedStyle(document.querySelector('.site-header')).backgroundColor,
sectionBackgrounds: [...document.querySelectorAll('main > section')].map(section => ({
  id: section.id || section.className,
  background: getComputedStyle(section).backgroundColor,
})),
themeColor: document.querySelector('meta[name="theme-color"]').content,
```

Use these assertions in the existing visual-token test:

```js
expect(tokens.paper).toBe('#fcfbfa'); // Shared root palette stays unchanged.
expect(tokens.bodyBackground).toBe('rgb(255, 255, 255)');
expect(tokens.headerBackground).toBe(tokens.bodyBackground);
expect(tokens.heroBackground).toBe(tokens.bodyBackground);
expect(tokens.footerBackground).toBe(tokens.bodyBackground);
expect(tokens.integrationsBackground).toBe(tokens.bodyBackground);
expect(tokens.themeColor).toBe('#ffffff');
for (const section of tokens.sectionBackgrounds) {
  expect(section.background, `${section.id} has a white surface`).toBe('rgb(255, 255, 255)');
}
```

Add a separate Playwright test that loops over `['', 'da/']`, opens the public homepage and asserts:

```js
const result = await page.evaluate(() => ({
  sections: [...document.querySelectorAll('main > section')].every(
    section => getComputedStyle(section).backgroundColor === 'rgb(255, 255, 255)',
  ),
  theme: document.querySelector('meta[name="theme-color"]').content,
  storyText: getComputedStyle(document.querySelector('.story-panel-copy h3')).color,
  storyPaper: getComputedStyle(document.querySelector('.story-paper')).fill,
  useCaseSurfaces: [...document.querySelectorAll('.use-case-example, .use-case-flow')].every(
    surface => getComputedStyle(surface).backgroundColor === 'rgb(255, 255, 255)',
  ),
}));
expect(result.sections).toBe(true);
expect(result.theme).toBe('#ffffff');
expect(result.storyText).toBe('rgb(33, 29, 30)');
expect(result.storyPaper).toBe('rgb(255, 255, 255)');
expect(result.useCaseSurfaces).toBe(true);
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
npx playwright test tests/ux/homepage.pw.mjs --project desktop -g "approved visual tokens|white surfaces"
```

Expected: FAIL because the current body is `rgb(252, 251, 250)`, `#integrations` is `rgb(243, 240, 239)`, the supply-chain section is dark and the theme colour is `#fffcf7`.

- [ ] **Step 3: Add the minimal homepage surface implementation**

Append this block to `css/site.css`:

```css
/* Production homepage: white page-owned surfaces; media keeps its own palette. */
body.home {
  --mr-bg: #ffffff;
  --mr-surface: #ffffff;
  background: #ffffff;
}
.home :is(.site-header, .site-header.is-scrolled, .nav, .site-footer, main > section) {
  background-color: #ffffff;
}
.home :is(
  .commercial-entrypoints .related-link,
  .note,
  .use-case-example,
  .use-case-flow,
  .time-cost
) {
  background-color: #ffffff;
}
```

Change the existing rule `.home #results { background: var(--paper-raised); }` to `background: #ffffff` so the ID-specific legacy rule cannot restore the grey band. Do not alter any `--paper`, `--paper-raised` or `--rose` declarations.

Append this block to `css/supply-chain-story.css`:

```css
/* The public homepage uses the light workflow; dark media remains unchanged. */
.home .supply-chain-story {
  --story-surface: #ffffff;
  --story-surface-raised: #ffffff;
  --story-text: var(--ink);
  --story-text-muted: var(--muted-on-light);
  --story-line: var(--hairline-light);
  --story-accent: var(--accent);
  border-block: 1px solid var(--hairline-light);
}
```

Change `index.html` line 11 to:

```html
<meta name="theme-color" content="#ffffff">
```

Regenerate the Danish homepage:

```bash
npm run build:locales
```

Expected: the build reports the Danish public pages and updates `da/index.html` without manual edits.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run:

```bash
npx playwright test tests/ux/homepage.pw.mjs tests/ux/supply-chain-story.pw.mjs --project desktop
npx playwright test tests/ux/homepage.pw.mjs tests/ux/supply-chain-story.pw.mjs --project phone
```

Expected: PASS on both projects, including white surfaces, readable workflow panels, existing interactions and no horizontal overflow.

- [ ] **Step 5: Verify visual output and production safeguards**

Run `npm run dev -- --host 127.0.0.1 --port 7100` temporarily. Capture English desktop and phone screenshots plus the Danish desktop homepage; inspect the hero, light supply-chain workflow, results, use cases, calculator, maps, team, FAQ, contact and footer. Stop the development server before delivery.

Run:

```bash
npm test
npm run ux-gate
```

Expected: all applicable Node and Playwright checks pass. Confirm no failed resources, browser errors, horizontal overflow, altered public demo destinations or false availability claims. If a pre-existing unrelated failure appears, record the exact failing check and do not claim full production readiness.

- [ ] **Step 6: Review the final diff**

Run:

```bash
git status --short
git diff --check
git diff -- index.html css/site.css css/supply-chain-story.css da/index.html tests/ux/homepage.pw.mjs
```

Expected: no whitespace errors and no unrelated files. Existing untracked commercial font files must remain untouched. Production release, merge and runtime verification are reported separately and follow the owner-merged release path; do not claim deployment from local checks alone.
