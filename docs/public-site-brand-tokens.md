# Public-site white-label colors and logos

The default theme is MR Software. Its values come from `design-tokens/`, which the FigCraft file holds as variables; see [design-tokens.md](design-tokens.md). Change them there, not in the `:root` rule. A customer theme is opt-in for a page or generated set of pages: set `data-brand="customer-slug"` on the root HTML element. Do not select a theme from URL parameters or change application, tenant, or authorization logic.

The public default takes its bordeaux accent (`#8a1c2c`) from the logo. Use it
for primary actions, links and selection, with off-white backgrounds and quiet
neutral surfaces. The homepage, contact page and demo centre share these
tokens. The `rose` token provides a soft accent surface for small grouped
elements; large sections use neutral surfaces. Green, amber and error red
retain their status meanings. The logo artwork and private application themes
are separate.

Add one reviewed rule to `css/brand-tokens.css` for each real customer. Keep the public logo in `/assets/images/brand/`. Example only (do not publish another customer's artwork without approval):

```css
:root[data-brand="example-customer"] {
  --accent: #174E68;
  --accent-hover: #113B50;
  --accent-tint: #174E68;
  --accent-ink: #FFFFFF;
  --brand-logo: url("/assets/images/brand/example-customer.svg");
}
```

New UI uses the existing semantic tokens, not ad hoc hex values. Themes may override colors and the mark only; spacing, typography, components, and behavior stay shared. Omitted values inherit the default palette. The header and footer mark share the same logo hook; link accessibility labels are not set by CSS. When authoring a branded page, use the customer’s approved accessible home-link name and keep a correct fallback image in the HTML. The public-site tokens do not theme the private product apps or admin.

Run `node --test tests/brand-tokens.test.mjs`, `npm run check:locales` and `npm run test:browser`. Check both English and Danish pages on desktop and mobile before publishing a theme.
