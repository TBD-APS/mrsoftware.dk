# Design tokens: Penpot is where the look is changed

The colours, fonts, type sizes, spacing and corners of mrsoftware.dk and demos.mrsoftware.dk come from `design-tokens/`. The same tokens live in the Penpot file [MR Software websites](https://design.penpot.app/?screen=workspace&team-id=d8b5dc91-8a10-80c6-8009-18b11f936a81&file-id=6609c272-5279-8153-8009-18b15fa193c7&layout=tokens), so a change made there reaches the site through a pull request.

## What is where

| Path | What it holds |
|---|---|
| `design-tokens/mr-software/base.json` | Fonts, type sizes, spacing, page width, header height and corners, shared with shop.mrsoftware.dk |
| `design-tokens/mr-software/colours.json` | The MR Software palette (demos, backoffice and the shop) |
| `design-tokens/mr-software/public-site.json` | Where the public site differs from that palette |
| `design-tokens/$themes.json` | Theme `Site/mrsoftware.dk` (base + colours + public-site) and `Site/demos.mrsoftware.dk` (base + colours) |
| `design-tokens/css.json` | Which CSS variable each token writes, in `css/brand-tokens.css`, `css/site.css` and `commercial/src/styles/tokens.css` |

The files use the W3C design tokens format in the folder layout Penpot exports: one JSON file per set, plus `$themes.json` and `$metadata.json`. Sets for other sites (`shoppy/shop`, `shoppy/the-room`) are in the Penpot file and in TBD-APS/shoppy, not here.

## Change a colour and get it live

1. In Penpot, open the file, then the Tokens tab, and edit the token (for example `color.accent` in the set `mr-software/colours`). Every board that uses the token changes with it.
2. In this repository: `PENPOT_ACCESS_TOKEN=… npm run tokens:pull`. It fetches the file's tokens (`get-file-tokens`), keeps this site's sets and themes, and writes the new values into the CSS. Without an access token, export the tokens from Penpot (Tokens tab → Tools → Export, one file) and run `npm run tokens:pull -- --from ~/Downloads/tokens.json`.
3. Check the pages, commit the changed `design-tokens/` and CSS files, and open a pull request. The release after the merge puts it live.

Create the access token in Penpot under Your account → Integrations → Personal access tokens. Keep it out of the repository.

## Rules

- `npm run tokens:check` (and `tests/design-tokens.test.mjs`) fails when a CSS value differs from its token. Change a mapped value in the tokens, then run `npm run tokens:build`; editing the CSS by hand is undone by the next build.
- Every token in this site's sets must write a CSS variable. A new token needs an entry in `css.json`.
- Customer themes (`:root[data-brand="…"]` in `css/brand-tokens.css`) stay hand-written; see [public-site-brand-tokens.md](public-site-brand-tokens.md).
- Some values stay in the CSS because Penpot has no token type for them: the middle term of the fluid sizes (`clamp(min, 1.5rem + 3.4vw, max)`; Penpot holds min and max), easing curves and durations, and the font fallback stacks (Penpot holds the first font). A new font family also needs its font files and `@font-face` rule.
