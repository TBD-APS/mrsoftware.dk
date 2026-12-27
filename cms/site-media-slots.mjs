// Every place on mrsoftware.dk for a picture or a film, in the order a visitor meets them. docs/media-plan.md says
// what ties them together. The ids are permanent: the CMS files a picture under its id, so never rename or reuse one.
// The texts are what the editor reads in the CMS, so they are Danish.
export const mediaPages = Object.freeze({ home: 'Forside', tradey: 'Tradey', producey: 'Producey', shippy: 'Shippy', roady: 'Roady' });

const image = (page, id, title, ratio, show, why) => ({ id, page, kind: 'image', title, ratio, show, why });
const film = (page, id, title, seconds, show, why) => ({ id, page, kind: 'video', title, ratio: '16:9', seconds, show, why });
const portrait = (id, name) => image('home', id, 'Holdet: ' + name, '4:5',
  'Portræt i dagslys med øjnene i kameraet. Almindeligt tøj, ingen studiebaggrund.', 'Du ved, hvem du taler med.');

export const mediaSlots = Object.freeze([
  image('home', 'home-hero', 'Øverst på forsiden', '16:9',
    'Kassen med den vinrøde strop bliver givet videre ved modtagelsen.', 'Vi er der, hvor arbejdet sker.'),
  image('home', 'home-tradey', 'Kortet Tradey', '4:3',
    'Vareprøver og leverandørtilbud på et bord. Den vinrøde strop ligger klar.', 'Her begynder varens rejse.'),
  image('home', 'home-producey', 'Kortet Producey', '4:3',
    'Kassen på hylden i fabrikkens lager, med lokationen på reolen.', 'Du kan altid finde varen.'),
  image('home', 'home-shippy', 'Kortet Shippy', '4:3',
    'Kassen på en palle ved siden af en speditør med papirerne i hånden.', 'Kunde og speditør ser det samme.'),
  image('home', 'home-roady', 'Kortet Roady', '4:3',
    'Kassen bliver båret ind ad bagdøren til en butik.', 'Varen når frem.'),
  image('home', 'home-ready', 'Varen gøres klar', '16:9',
    'Kassen står pakket med den vinrøde strop, klar til at blive sendt afsted.', 'Ordren er klar til at gå afsted.'),
  image('home', 'home-underway', 'Se varen undervejs', '16:9',
    'Kassen på havnen eller terminalen, på vej fra den ene til den næste.', 'Du mister den ikke af syne.'),
  image('home', 'home-ramp', 'Modtagelsen registreres', '16:9',
    'Kassen med den vinrøde strop på læsserampen, mens et menneske arbejder med den.', 'Modtagelsen bliver registreret.'),
  image('home', 'home-arrived', 'Varen er fremme', '16:9',
    'Kassen bliver givet fra den ene til den anden.', 'Aftalen er holdt.'),
  film('home', 'home-demo', 'Demo', 45,
    'Roady fra ordre til modtagelse. Skift mellem skærmen og hænderne på varen.', 'Se det virke, før du skriver til os.'),
  image('home', 'home-proof', 'Kundecase: Workslip', '16:9',
    'En sag på skærmen i Workslip med opdigtede navne.', 'Beviset: sådan ser en sag ud, når den kan findes igen.'),
  portrait('home-rasmus', 'Rasmus'),
  portrait('home-mahad', 'Mahad'),
  portrait('home-william', 'William'),
  image('home', 'home-start', 'Sådan kommer I i gang', '16:9',
    'En af os ved et bord hos en kunde, med papir og kaffe.', 'Det første skridt er en snak.'),

  image('tradey', 'tradey-hero', 'Øverst på siden', '16:9',
    'En indkøber med vareprøver og tilbud foran sig.', 'Vi kender jeres bord.'),
  film('tradey', 'tradey-film', 'Hvad er Tradey?', 30,
    'Fra leverandørtilbud til ordrekladde, på skærmen.', 'Ét forløb fra start til slut.'),
  image('tradey', 'tradey-screen', 'Hvad kan det?', '16:9',
    'Skærmbillede af tilbud med avancen synlig. Opdigtede navne.', 'Du ser avancen, før du køber.'),

  image('producey', 'producey-hero', 'Øverst på siden', '16:9',
    'En lagermedarbejder stiller kassen på plads i fabrikkens lager.', 'Vi kender jeres gulv.'),
  film('producey', 'producey-film', 'Hvad er Producey?', 30,
    'En vare bliver modtaget. Batch og udløb bliver registreret, og lageret tæller op.', 'Ét forløb fra start til slut.'),
  image('producey', 'producey-screen', 'Hvad kan det?', '16:9',
    'Skærmbillede af lageret pr. vare, lokation, batch og udløb. Opdigtede navne.', 'Du ser, hvor varen ligger.'),

  image('shippy', 'shippy-hero', 'Øverst på siden', '16:9',
    'Kassen på vej ind i en container, mens speditøren følger med.', 'Vi kender jeres rampe.'),
  film('shippy', 'shippy-film', 'Hvad er Shippy?', 30,
    'En indkøbsordre fra oprettet til leveret, med et dokument på.', 'Ét forløb fra start til slut.'),
  image('shippy', 'shippy-screen', 'Hvad kan det?', '16:9',
    'Skærmbillede af én indkøbsordre med varelinjer, dokumenter og status. Opdigtede navne.', 'Alle ser den samme ordre.'),

  image('roady', 'roady-hero', 'Øverst på siden', '16:9',
    'En butiksansat tæller varer ved bagdøren. Kassen står øverst.', 'Vi kender jeres bagdør.'),
  film('roady', 'roady-film', 'Hvad er Roady?', 30,
    'En levering kommer, varerne bliver talt, og en forskel får et foto.', 'Ét forløb fra start til slut.'),
  image('roady', 'roady-screen', 'Hvad kan det?', '16:9',
    'Skærmbillede af planlagte stop på kortet. Opdigtede navne.', 'Hovedkontor og butik ser det samme.'),
].map(Object.freeze));

export const mediaSlot = id => {
  const slot = mediaSlots.find(item => item.id === id);
  if (!slot) throw new Error('Unknown media place: ' + id);
  return slot;
};
export const mediaFormat = ({ kind, ratio, seconds }) =>
  (kind === 'video' ? `Film · ${ratio} · højst ${seconds} sekunder · uden lyd` : `Billede · ${ratio}`);

// Marks every selectable private preview place, including empty placeholders.
// data-media-empty distinguishes placeholders; public pages carry neither mark.
export const mediaMark = (id, preview) => (preview ? ` data-media-slot="${mediaSlot(id).id}"` : '');

// Only the private CMS preview draws an empty place. A visitor never sees one.
export function mediaPlace(id, preview) {
  const slot = mediaSlot(id);
  return preview ? `<div class="media-place" lang="da"${mediaMark(id, preview)} data-media-empty style="aspect-ratio:${slot.ratio.replace(':', '/')}"><strong>${
    slot.kind === 'video' ? 'Film' : 'Billede'} mangler</strong><span>${slot.show}</span><small>${mediaFormat(slot)}</small></div>` : '';
}

// A picture or a film the owner has put in a place, as the CMS keeps it (Platform's services/cms, SiteMedia.cs):
// { picture: { file, width, height }, small?: { file, width, height }, film?: file, alt: { da, en } }.
// A file is named by its content. With a film, the picture is what stands there until it plays.
const mediaTypes = { webp: 'image/webp', jpg: 'image/jpeg', mp4: 'video/mp4' };
export const mediaFileType = name => mediaTypes[/^[a-f0-9]{64}\.(webp|jpg|mp4)$/.exec(name ?? '')?.[1]];
export const mediaFiles = ({ picture, small, film }) => [picture.file, small?.file, film].filter(Boolean);
export const mediaTextLength = 240;
// What the CMS takes in one upload.
export const mediaUploadLimits = Object.freeze({ 'image/webp': 4 * 1024 * 1024, 'image/jpeg': 4 * 1024 * 1024, 'video/mp4': 24 * 1024 * 1024 });

const only = (value, keys) => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));
const isPicture = value => only(value, ['file', 'width', 'height']) && /^image\//.test(mediaFileType(value.file)) &&
  [value.width, value.height].every(size => Number.isInteger(size) && size >= 16 && size <= 4096);
export const isMediaText = value => typeof value === 'string' && value.trim() !== '' && value.length <= mediaTextLength &&
  !/[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value);
export const isMedia = (id, media) => {
  const slot = mediaSlots.find(item => item.id === id);
  return Boolean(slot) && only(media, ['picture', 'small', 'film', 'alt']) && isPicture(media.picture) &&
    (media.small === undefined || isPicture(media.small)) &&
    (slot.kind === 'video' ? mediaFileType(media.film) === 'video/mp4' : media.film === undefined) &&
    only(media.alt, ['da', 'en']) && isMediaText(media.alt.da) && isMediaText(media.alt.en);
};

// The classes of the pictures the front page already had, so a published one takes their place and their motion.
const journeyLook = { picture: 'minimum-follow-picture', image: 'minimum-journey-image' };
const looks = {
  // The top of the front page turns into its phone layout sooner than the other pages.
  'home-hero': { first: true, phone: '47.5rem', image: 'minimum-own' }, 'home-proof': { image: 'minimum-proof-image' },
  'home-rasmus': {}, 'home-mahad': {}, 'home-william': {},
  'home-ready': journeyLook, 'home-underway': journeyLook, 'home-ramp': journeyLook, 'home-arrived': journeyLook,
};
const attribute = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Draws a filled place. The public site and the CMS preview both use it, so the owner sees what a visitor will see.
export function mediaElement(id, { picture, small, film, alt }, { locale = 'da', preview = false, address = file => '/media/' + file } = {}) {
  const look = looks[id] ?? { image: 'minimum-media' };
  const text = attribute(alt[locale] ?? alt.en);
  // The owner describes a picture in Danish and English. The other languages read the English words as English.
  const lang = Object.hasOwn(alt, locale) ? '' : ' lang="en"';
  const size = `width="${picture.width}" height="${picture.height}"`;
  const named = (look.image ? ` class="${look.image}"` : '') + mediaMark(id, preview);
  if (film) {
    return `<video${named} ${size} poster="${address(picture.file)}" aria-label="${text}"${lang} controls muted playsinline preload="none"><source src="${address(film)}" type="video/mp4"></video>`;
  }
  return `<picture${look.picture ? ` class="${look.picture}"` : ''}>${small ? `<source media="(max-width: ${look.phone ?? '39rem'})" srcset="${address(small.file)}">` : ''
    }<img${named} src="${address(picture.file)}" ${size} alt="${text}"${lang} ${look.first ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}></picture>`;
}

// The places on a rendered preview page that have their picture or film.
export const filledPlaces = html =>
  [...html.matchAll(/ data-media-slot="([a-z-]+)"(?! data-media-empty)/g)].map(match => match[1]);

// The strap that ties the pictures together also marks the places that wait for one.
export const mediaPlaceStyle = `body.minimum-site *{animation:none!important;transition:none!important}
.media-place{box-sizing:border-box;position:relative;display:flex;flex-direction:column;gap:.35rem;width:100%;min-width:0;max-width:60rem;margin-block-end:1rem;padding:1rem 2.5rem 1rem 1rem;border:1px solid #000;background:#fff;color:#000;font-size:.875rem;line-height:1.35}
.media-place::after{content:"";position:absolute;inset-block:0;inset-inline-end:1rem;width:.6rem;background:#8a1c2c}
.media-place small{font-size:.75rem}
.minimum-team .media-place{height:22rem;margin:0}
[data-media-slot][data-media-shown]{outline:4px solid #8a1c2c;outline-offset:4px}`;
