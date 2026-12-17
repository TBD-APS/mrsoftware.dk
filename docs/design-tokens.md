# Design tokens: change the look in FigCraft

The colours, fonts, type sizes, spacing and corners of mrsoftware.dk and demos.mrsoftware.dk come from `design-tokens/`. The FigCraft file **MR Software websites** (`mr-software-websites.figcraft`, kept with the design files) holds the same tokens as variables, so a change made there reaches the site through a pull request.

## What is where

| Path | What it holds |
|---|---|
| `design-tokens/mr-software/base.json` | Fonts, type sizes, spacing, page width, header height and corners, shared with shop.mrsoftware.dk |
| `design-tokens/mr-software/colours.json` | The MR Software palette (demos, backoffice and the shop) |
| `design-tokens/mr-software/public-site.json` | Where the public site differs from that palette |
| `design-tokens/$themes.json` | Theme `Site/mrsoftware.dk` (base + colours + public-site) and `Site/demos.mrsoftware.dk` (base + colours) |
| `design-tokens/css.json` | Which CSS variable each token writes, in `css/brand-tokens.css`, `css/site.css` and `commercial/src/styles/tokens.css` |

The files use the W3C design tokens format, one JSON file per set plus `$themes.json` and `$metadata.json`. Sets for the shops (`shoppy/shop`, `shoppy/the-room`) are in TBD-APS/shoppy, not here.

In FigCraft the tokens are variables in the collection **Site**, with one mode per site: `mrsoftware.dk` and `demos.mrsoftware.dk` from this repository, `shop.mrsoftware.dk` and `theroom.mrsoftware.dk` from TBD-APS/shoppy. A token is a variable of the same name with slashes: `color.accent` is `color/accent`. A token that refers to another, such as `{color.ink}`, is an alias in FigCraft.

## Change a colour and get it live

1. In FigCraft, open the file and edit the variable in the Variables panel, for example `color/accent` in the collection Site. Every page and component bound to it changes with it. Save the file.
2. In this repository: `npm run tokens:pull -- --from path/to/mr-software-websites.figcraft`. It reads the Site variables with `figcraft-cli`, writes the changed values into the token sets and the new values into the CSS, and lists both.
3. Check the pages, commit the changed `design-tokens/` and CSS files, and open a pull request. The release after the merge puts it live.

`pull` also reads the variables JSON that FigCraft's `variable.export` writes, so it works without `figcraft-cli` on the machine.

The other way, `npm run tokens:export -- --to <file>.figcraft` writes the tokens into the file's variables (or `--to <file>.json` writes the variables JSON for `variable.import`). Run it after a token changes here, so FigCraft shows what the site has.

## Rules

- `npm run tokens:check` (and `tests/design-tokens.test.mjs`) fails when a CSS value differs from its token. Change a mapped value in the tokens, then run `npm run tokens:build`; editing the CSS by hand is undone by the next build.
- `base.json` and `colours.json` are identical copies in TBD-APS/shoppy. `design-tokens/mr-software/shared-tokens.lock` stores the sha256 of each file's raw bytes. The same test fails when a hash no longer matches. Update `base.json`, `colours.json` and `shared-tokens.lock` together in both repositories.
- Every token in this site's sets must write a CSS variable. A new token needs an entry in `css.json`. `pull` skips variables this repository has no token for (the shops' tokens, or one added only in FigCraft) and lists them: add a new token here first.
- A token both sites take from one set (most of `mr-software/colours`) must have the same value in both modes. `pull` stops when they differ. To give one site its own value, add the token to that site's set, such as `mr-software/public-site`.
- Customer themes (`:root[data-brand="…"]` in `css/brand-tokens.css`) stay hand-written; see [public-site-brand-tokens.md](public-site-brand-tokens.md).
- Some values stay in the CSS because a token holds one value: the middle term of the fluid sizes (`clamp(min, 1.5rem + 3.4vw, max)`; the tokens hold min and max), easing curves and durations, and the font fallback stacks (the tokens hold the first font). A new font family also needs its font files and `@font-face` rule.
