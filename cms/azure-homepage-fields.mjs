// Allocate IDs once; they follow the meaning of the field, not its position or wording.
// The same contract drives the public modules, the Platform catalogue and the private editor.
export const homepageModuleTitles = Object.freeze({"hero": "Intro", "products": "Produkter", "proof": "Kundecase", "demo": "Demo", "pricing": "Priser", "contact": "Kontakt"});
export const homepageFields = Object.freeze([
  ["hero", "title", "cms_x23d25wx", "Overskrift", 96],
  ["hero", "intro", "cms_2yvsj9e2", "Beskrivelse", 320],
  ["products", "title", "cms_w4c6tfnm", "Overskrift", 96],
  ["products", "tradey", "cms_wz7x7vjv", "Tradey", 320],
  ["products", "producey", "cms_bskn2mgv", "Producey", 320],
  ["products", "shippy", "cms_qh2cc838", "Shippy", 320],
  ["products", "roady", "cms_23gtvw87", "Roady", 320],
  ["proof", "kicker", "cms_a4tgynf4", "Overlinje", 96],
  ["proof", "title", "cms_r276zgrc", "Overskrift", 96],
  ["proof", "beforeLabel", "cms_q3h2bxqb", "Før · titel", 96],
  ["proof", "before", "cms_38vcsbc5", "Før · tekst", 320],
  ["proof", "afterLabel", "cms_cxhjfznw", "Efter · titel", 96],
  ["proof", "after", "cms_chs9rstg", "Efter · tekst", 320],
  ["demo", "title", "cms_smaxje7b", "Overskrift", 96],
  ["demo", "intro", "cms_ggd839sa", "Beskrivelse", 320],
  ["demo", "cta", "cms_2grakpx8", "Knaptekst", 96],
  ["pricing", "title", "cms_khmge296", "Overskrift", 96],
  ["pricing", "intro", "cms_r6zsv35k", "Beskrivelse", 320],
  ["contact", "title", "cms_7qaye89d", "Overskrift", 96],
  ["contact", "intro", "cms_v8ag7aeg", "Beskrivelse", 320],
  ["contact", "cta", "cms_mbgtxmdt", "Knaptekst", 96],
].map(([module, key, id, label, maxLength]) =>
  Object.freeze({ module, key, id, label: homepageModuleTitles[module] + ' · ' + label, maxLength })));
