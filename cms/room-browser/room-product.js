// Fixed parts of Shoppy's ProductDisplay, on either side of the published product sections.
// They have no editable fields and never participate in a draft. The films use stills.
import {pageShop} from './room-contract.js';
const element = (tag, text) => Object.assign(document.createElement(tag), {textContent: text ?? ''});
const picture = (name, alt = '') => Object.assign(element('img'), {src: new URL(name, import.meta.url).href, alt});
function fixed(name) {
  const section = element('section');
  section.className = 'shop-fixed';
  const label = element('small', 'Låst · ' + name);
  label.lang = 'da';
  section.append(label);
  return section;
}

function demonstration(da) {
  const section = fixed('Demonstration');
  const title = element('h2', da ? 'Sådan virker blenderen' : 'How the blender works');
  title.append(element('span', da ? 'Se trin for trin' : 'See it step by step'));
  const still = element('div');
  still.className = 'shop-film';
  const unit = element('div');
  for (const part of ['cup', 'ring', 'base']) unit.append(picture('./the-room-tour-' + part + '.webp'));
  still.append(unit);
  section.append(title, still);
  return section;
}

const legacyVideos = [
  {poster:'./the-room-mango-pudding-poster.webp', da:'Mango- og chiabudding i en MOI STUDIO-blender', en:'Mango and chia pudding in a MOI STUDIO blender'},
  {poster:'./the-room-green-blender-jump-poster.webp', da:'Den grønne MOI STUDIO hopper i vandet', en:'The green MOI STUDIO jumps into the water'},
];

function videos(locale, profile, image) {
  const entries = profile ? profile.productVideos : pageShop.blender && legacyVideos;
  if (!entries?.length) return null;
  const section = fixed('Produktvideoer');
  const clips = element('div');
  clips.className = 'shop-clips';
  for (const clip of entries) {
    const card = element('div');
    card.append(element('h3', clip[locale]), profile ? image(clip, '') : picture(clip.poster));
    clips.append(card);
  }
  section.append(element('h2', pageShop.blender ? locale === 'da' ? 'Se blenderen i brug' : 'See the blender in use'
    : locale === 'da' ? 'Se produktet i brug' : 'See the product in use'), clips);
  return section;
}

function buybox(offer, da, load) {
  const detail = element('div');
  detail.className = 'shop-product';
  const gallery = element('div');
  const main = element('div');
  main.className = 'shop-cover';
  const thumbs = element('div');
  thumbs.className = 'shop-thumbs';
  gallery.append(main, thumbs);
  const select = button => {
    for (const thumb of thumbs.children) thumb.setAttribute('aria-pressed', String(thumb === button));
    main.replaceChildren(button.firstChild.cloneNode(true));
  };
  for (const image of offer.images) {
    const button = element('button');
    button.type = 'button';
    button.disabled = true;
    const photo = element('img');
    photo.alt = image.alt;
    button.append(photo);
    button.onclick = () => select(button);
    thumbs.append(button);
    load(image).then(url => {
      photo.src = url;
      button.disabled = false;
      if (button === thumbs.firstChild && !main.childElementCount) select(button);
    }).catch(() => {
      button.remove();
      if (!main.childElementCount && thumbs.firstChild && !thumbs.firstChild.disabled) select(thumbs.firstChild);
      if (!thumbs.childElementCount) main.textContent = 'Produktbillederne kunne ikke hentes.';
    });
  }
  if (!offer.images.length) main.textContent = da ? 'Intet produktbillede' : 'No product image';
  const buy = element('div');
  const price = element('p');
  const money = new Intl.NumberFormat(da ? 'da-DK' : 'en-DK', {style: 'currency', currency: 'DKK'});
  price.append(element('strong', money.format(offer.priceMinor / 100)), da ? ' Inkl. moms' : ' Including VAT');
  const buyNow = offer.canBuy ? (da ? 'Køb nu' : 'Buy now') : (da ? 'Se ordreoversigt' : 'See order overview');
  const action = element('div', offer.available ? buyNow : (da ? 'Udsolgt' : 'Sold out'));
  action.className = 'shop-buy';
  buy.append(element('h2', offer.name), price, action);
  for (const [title, text] of [[da ? 'Produktinfo' : 'Product information', offer.description],
    [da ? 'Specifikationer' : 'Specifications', offer.specifications]]) {
    if (!text) continue;
    const info = element('details');
    info.append(element('summary', title), element('p', text));
    buy.append(info);
  }
  const facts = da ? ['Levering', 'Betaling hos Stripe', '14 dages fortrydelsesret', '2 års reklamationsret']
    : ['Delivery', 'Payment with Stripe', '14-day right of withdrawal', '2-year right to complain'];
  for (const [i, fact] of facts.entries()) {
    const row = element('div', fact);
    if (!i && offer.deliveryNote) row.append(element('small', offer.deliveryNote));
    buy.append(row);
  }
  buy.append(element('u', da ? 'Levering og retur' : 'Delivery and returns'), '  ', element('u', da ? 'Spørg os om varen' : 'Ask us about the item'));
  detail.append(gallery, buy);
  return detail;
}

export function productContext(context, call, loadMedia) {
  const request = {context, document: pageShop.document};
  const pictures = new Map();
  function load({source, key}) {
    const id = source + key;
    if (!pictures.has(id)) pictures.set(id, loadMedia({...request, source, key})
      .then(blob => URL.createObjectURL(blob)).catch(error => { pictures.delete(id); throw error; }));
    return pictures.get(id);
  }
  return (locale, profile, image) => {
    const sku = profile?.featuredSku ?? pageShop.blender?.sku;
    const path = profile ? encodeURIComponent(sku.toLowerCase()) : pageShop.blender?.path;
    const da = locale === 'da';
    const product = fixed('Produkt, køb og levering' + (sku ? ' · ' + sku : ''));
    const link = element('a', 'Åbn produktsiden ↗');
    link.lang = 'da';
    const productHref = origin => {
      try {
        const base = new URL(origin);
        if (!path || base.protocol !== 'https:' || base.origin !== origin) return '';
      } catch { return ''; }
      return origin + '/' + (da ? 'produkter' : 'en/products') + '/' + path;
    };
    const href = productHref(profile?.shopOrigin);
    if (href) link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    product.firstChild.append(link);
    const loading = element('p', 'Henter varen fra ' + (profile?.brand ?? pageShop.brand) + '…');
    loading.lang = 'da';
    product.append(loading);
    const articles = fixed('Relaterede artikler');
    articles.hidden = true;
    call('room-product-preview', {...request, locale, ...(profile ? {useProfile:true} : {})}).then(offer => {
      if (!link.getAttribute('href')) {
        const next = productHref(offer.shopOrigin);
        if (next) link.href = next;
      }
      loading.replaceWith(buybox(offer, da, load));
      if (!offer.articles?.length) return;
      const grid = element('div');
      grid.className = 'shop-articles';
      for (const article of offer.articles) {
        const card = element('article');
        card.append(element('h3', article.title), element('p', article.intro));
        if (article.image && profile) card.prepend(image(article.image, article.image.alt || article.title));
        else if (article.image) load(article.image).then(src =>
          card.prepend(Object.assign(element('img'), {src, alt:article.image.alt}))).catch(() => {});
        grid.append(card);
      }
      articles.append(element('h2', da ? 'Artikler og gode idéer' : 'Articles and ideas'), grid);
      articles.hidden = false;
    }).catch(() => { loading.textContent = 'Varen kunne ikke hentes. Du kan stadig redigere sektionerne.'; });
    const clips = videos(locale, profile, image);
    const steps = pageShop.blender && demonstration(da);
    return profile
      ? {before: [product, clips, steps].filter(Boolean), after: [articles]}
      : {before: [product, steps].filter(Boolean), after: [clips, articles].filter(Boolean)};
  };
}
