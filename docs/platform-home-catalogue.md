# Platform CMS: prepare the first homepage catalogue

This read-only export is separate from the live v1 CMS. From the exact reviewed
website checkout, run:

```sh
npm ci --no-audit --no-fund
node tools/build-locales.mjs --check
node tools/platform-home-catalogue.mjs > /tmp/website-home-catalogue.json
```

The resulting Boney CMS v2 JSON contains the `home-page` document and the
bundled Danish and English text. It includes the hero heading, emphasis and
demo-button label, but not link destinations, metadata, assets or v1 drafts
and publications. No cloud environment, store, identity or publication is
modified by the export. The v1 public renderer ignores the new v2 markers.

Three explicit v2 markers live in the homepage and follow its locale build.
Existing v1 text markers have permanent v2 IDs in
[`cms/platform-home-legacy-ids.json`](../cms/platform-home-legacy-ids.json).
They were allocated once, not derived from text or DOM position. Keep the ID
when moving or editing a field, retire it on removal, and never reuse it. The
export stops on unexpected marker or locale drift rather than silently dropping
a translation. Changing this ownership requires an explicit reviewed catalogue
change, not a bulk regeneration of IDs.

Use the reviewed Platform release path to validate and compute
`catalogueVersion` using Boney's canonical validator. Keep the exact website
source SHA, canonical catalogue SHA-256 and exact Authy org/application/
installation together in the release evidence. Only that release-side writer
may install the verified catalogue; the browser is not a catalogue writer.
Do not use the generated defaults to overwrite v1 live content. The first
pilot saves and previews a separate draft, not a public revision.


## Azure homepage catalogue

`node tools/platform-azure-home-catalogue.mjs` exports the new 21-field layout,
with stable IDs and safe plain-text defaults for both locales. It is an
alternative catalogue, not a bulk import from the old page. Keep existing
private revisions and do not run the initial installer against an installation
with a different active catalogue. Activation requires a reviewed catalogue
transition that preserves the earlier revision history, plus matching catalogue
pins for the private browser and the website release. See
[Azure homepage modules](./azure-public-origin.md#homepage-modules-and-editorial-handoff).
