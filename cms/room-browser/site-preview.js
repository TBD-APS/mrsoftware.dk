import { pageShop, roomDraftPreviewAllowed, roomDraftPreviewOrigin, validSiteProfile } from './room-contract.js';

// The two home text overrides are independent: an absent input is not an edit to empty text.
// Both are one line in the shop, also when a line break was typed or pasted here.
export function roomPreviewTextFields(readField) {
  const fields = {};
  for (const key of ['headline', 'lead']) {
    const value = readField(pageShop.text[key]);
    if (typeof value === 'string') fields[key] = value.replace(/[\r\n]+/g, ' ');
  }
  return fields;
}

export function roomSectionPreviewUrl(configuredOrigin, kind, locale, shop, ground) {
  if (!roomDraftPreviewAllowed(configuredOrigin) || !/^[a-z][a-zA-Z]+$/.test(kind) ||
      (locale !== 'da' && locale !== 'en') || (shop !== 'her-nordic' && shop !== 'he-nordic') ||
      (ground !== 'white' && ground !== 'ivory')) return null;
  return new URL('/?cms-preview#section/' + kind + '/' + locale + '/' + shop + '/' + ground, roomDraftPreviewOrigin);
}

export function roomDraftPreviewUrl(configuredOrigin, page, locale, slug = '') {
  if (!roomDraftPreviewAllowed(configuredOrigin)) return null;
  // An article without a selected published slug cannot be rendered by the preview protocol.
  if (page === 'article' && (typeof slug !== 'string' || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) return null;
  return new URL('/?cms-preview#' + page + '/' + locale + (slug ? '/' + slug : ''), roomDraftPreviewOrigin);
}

// Give a cold storefront time to send room-ready, then a separate bounded render window.
// A duplicate ready signal never extends the deadline or sends a second unsaved snapshot.
export function roomPreviewHandshake({send, rendered, failed, schedule = setTimeout, cancel = clearTimeout}) {
  let phase = 'initial', timeout;
  const close = () => { if (timeout !== undefined) cancel(timeout); timeout = undefined; phase = 'closed'; };
  const fail = () => { if (phase === 'closed') return; close(); failed(); };
  const arm = (next, limit) => {
    if (timeout !== undefined) cancel(timeout);
    phase = next;
    timeout = schedule(() => { if (phase === next) fail(); }, limit);
  };
  return {
    start() { if (phase === 'initial') arm('ready', 30000); },
    receive(message) {
      if (phase === 'initial' || phase === 'closed') return;
      if (message === 'room-invalid') return fail();
      if (message === 'room-ready' && phase === 'ready') {
        arm('rendered', 15000);
        try { send(); } catch { fail(); }
      } else if (message === 'room-rendered' && phase === 'rendered') { close(); rendered(); }
    },
    close,
  };
}

const element = (tag, text, name) => Object.assign(document.createElement(tag), {
  textContent:text ?? '', className:name ?? '',
});
const labels = {
  hero:'Forsidetekst og film', offer:'Produkt og pris', grid:'Billedfelter', groups:'Produktgrupper', latest:'Nyeste artikler',
  catalogue:'Varekatalog', product:'Produkt og køb', articles:'Artikeloversigt', article:'Artikel',
  scenes:'Trin i guiden', membership:'Medlemskab', intro:'Indledning', seller:'Firmaoplysninger',
  signup:'Tilmelding', packages:'Pakker', modules:'Sektioner',
};
// Object property order can change in the API serializer. Array order is editorial.
export const fingerprint = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);

const slotKey = block => (block.page ?? 'home') + '/' + block.slot;

// Keep the site's defaults virtual. Saving a different page must not freeze the site's
// current defaults, and removing the final card is an explicit, persistent override.
export function templateState(profile, stored, canonical) {
  const values = new Map(profile.defaults.map(block => [slotKey(block), block]));
  const applied = new Set();
  for (const block of stored) {
    if (!block.slot) continue;
    const key = slotKey(block);
    if (values.get(key)?.kind !== block.kind) throw new Error('incompatible_template');
    applied.add(key);
  }
  const blocks = structuredClone([...stored, ...profile.defaults.filter(block => !applied.has(slotKey(block)))]);
  const defaults = new Map(profile.defaults.map(block => [slotKey(block), fingerprint(canonical([block]))]));
  const different = block => {
    if (!block.slot) return true;
    return fingerprint(canonical([block])) !== defaults.get(slotKey(block));
  };
  return {blocks, saved:() => blocks.filter(different)};
}

export function mountSite(data, expected, {call, request, photo, product, groups}) {
  const {profile, articles, promotion, newsletter, club} = data;
  if (!validSiteProfile(profile, expected)) throw new Error('incompatible_template');
  const menu = document.querySelector('[data-shop-page]');
  const links = menu.querySelector('[value="links"]');
  const current = menu.value;
  menu.replaceChildren(...profile.pages.map(page => new Option(page.title, page.id)), links);
  menu.value = current;
  for (const node of document.querySelectorAll('.shop-link-heading strong, body > header p')) node.textContent = profile.brand;
  document.title = profile.brand + ' kladde';
  for (const [name, value] of Object.entries(profile.theme)) document.body.style.setProperty('--room-' + name, value);
  const pictures = new Map();
  const image = (picture, alt) => {
    if (picture.preset) return Object.hasOwn(profile.presets, picture.preset) ? photo(picture.preset, alt) : document.createDocumentFragment();
    const id = picture.source + picture.key;
    if (!pictures.has(id)) pictures.set(id, request(picture).then(blob => URL.createObjectURL(blob))
      .catch(() => { pictures.delete(id); return null; }));
    const img = element('img');
    img.alt = alt;
    pictures.get(id).then(url => { if (url) img.src = url; else img.remove(); });
    return img;
  };
  const pageFor = id => profile.pages.find(page => page.id === id);
  const overview = document.getElementById('site-overview');
  const summary = overview.querySelector('summary');
  const articleRequests = new Map();
  const hero = document.getElementById('cms-preview');
  const home = document.createComment('Original text fields');
  hero.before(home);
  const restore = () => {
    if (hero.previousSibling !== home) home.after(hero);
  };
  function outline(page, blocks, locale) {
    overview.hidden = !page;
    if (!page) return;
    summary.textContent = 'Sideoverblik · ' + page.title;
    const rows = profile.pages.map(item => {
      const row = element('a');
      row.href = '#butik/' + encodeURIComponent(item.id) + (locale === 'en' ? '/en' : '/da');
      if (item === page) row.setAttribute('aria-current', 'page');
      const local = blocks.filter(b => b.kind !== 'announcement' && (b.page ?? 'home') === item.id);
      const count = local.filter(b => !b.slot).length;
      const stats = [];
      const grid = local.find(b => b.slot && b.kind === 'pictureGrid');
      if (grid) stats.push(grid.items.length === 1 ? '1 billedfelt' : grid.items.length + ' billedfelter');
      if (item.sections.includes('scenes')) stats.push(local.filter(b => b.slot).length + ' trin');
      if (count) stats.push(count === 1 ? '1 tilføjet sektion' : count + ' tilføjede sektioner');
      if (item.locales?.length === 1 && !pageShop.danishOnly) stats.push('Kun ' + item.locales[0].toUpperCase());
      if (item.sections.includes('signup') && !newsletter || item.sections.includes('membership') && !club) stats.push('Slået fra');
      row.append(element('strong', item.title), element('span', item.sections.slice(0,-1).map(key => labels[key]).join(' · ')));
      if (stats.length) row.append(element('span', stats.join(' · '), 'site-status'));
      row.onclick = () => { overview.open = false; };
      return row;
    });
    overview.lastElementChild.replaceChildren(...rows);
  }

  function viewFor(view) {
    const page = pageFor(view?.page);
    if (!page) return null;
    const locale = view.locale, da = locale === 'da';
    const money = value => new Intl.NumberFormat(da ? 'da-DK' : 'en-DK', {style:'currency',currency:'DKK'}).format(value / 100);
    const products = data.products[locale];
    const recent = articles.filter(card => card.locale === locale);
    let articlePicker;
    const selected = products.find(offer => offer.featured);
    const fixed = name => {
      const box = element('section', '', 'shop-fixed site-' + name);
      box.append(element('small', 'Låst · ' + labels[name]));
      return box;
    };
    function cards(name, entries, productsOnly = false) {
      const box = fixed(name);
      const title = productsOnly ? da ? 'Produkter' : 'Products' : name === 'articles' ? profile.brand + ' Universe'
        : da ? 'Artikler og gode idéer' : 'Articles and ideas';
      const list = element('div', '', 'site-cards');
      for (const entry of entries) {
        const card = element('article');
        if (entry.image) card.append(image(entry.image, entry.image.alt || entry.name || entry.title));
        card.append(element('h3', entry.title || entry.name));
        if (productsOnly) card.append(element('p', money(entry.priceMinor)));
        else if (name !== 'latest') card.append(element('p', entry.intro));
        list.append(card);
      }
      box.append(element('h2', title), list);
      if (!entries.length) box.append(element('p', 'Intet udgivet indhold at vise.'));
      if (name === 'latest') box.append(element('u', da ? 'Se alle artikler' : 'See all articles'));
      return box;
    }
    function article() {
      const box = fixed('article');
      box.firstChild.textContent = 'Artikel fra Shoppy · Sektionerne nedenfor vises på alle artikler';
      if (!recent.length) return box;
      const picker = articlePicker = element('select');
      picker.setAttribute('aria-label', 'Vis artikel');
      picker.append(...recent.map(card => new Option(card.title, card.slug)));
      const content = element('div');
      box.append(picker, content);
      picker.onchange = () => {
        const card = recent[picker.selectedIndex];
        const body = element('div');
        content.replaceChildren(element('h2', card.title), element('p', card.intro), body);
        if (card.image) body.before(image(card.image, card.image.alt));
        const key = locale + '/' + card.slug;
        if (!articleRequests.has(key)) articleRequests.set(key, call('room-article-preview', {slug:card.slug, locale})
          .catch(() => { articleRequests.delete(key); return null; }));
        articleRequests.get(key).then(result => {
          if (!result) return body.append(element('p', 'Artiklens tekst kunne ikke hentes.'));
          for (const p of result.paragraphs) {
            if (p.text) body.append(element(p.heading ? 'h3' : 'p', p.text));
            if (p.items.length) {
              const list = element('ul');
              list.append(...p.items.map(text => element('li', text)));
              body.append(list);
            }
          }
        });
      };
      picker.onchange();
      return box;
    }

    const campaign = promotion?.[locale] && !page.standalone ? element('div', '', 'site-campaign') : null;
    if (campaign) {
      campaign.append(element('strong', promotion[locale]));
      if (promotion.link?.[locale]) campaign.append(element('u', promotion.link[locale]));
      campaign.append(element('small', 'Låst · Aktiv kampagne i Shoppy'));
    }
    const before = [], after = [];
    // The slot factories never interpret HTML, selectors, URLs or JavaScript from a profile.
    for (const name of page.sections) {
      if (name === 'hero') {
        // Without a picture of its own, the page shows the headline as plain words, so no room is kept for one.
        const stage = element('div', '', profile.heroImage ? 'site-hero' : 'site-hero is-words');
        if (profile.heroImage) stage.append(photo(profile.heroImage, ''), element('small', 'Film · Stillbillede'));
        before.push(() => { stage.append(hero); return stage; });
      } else if (name === 'product') {
        const parts = product(locale, profile, image);
        before.push(...parts.before);
        after.push(...parts.after);
      } else if (name === 'offer' || name === 'intro') {
        before.push(render => render(name));
        if (name === 'offer' && selected) {
          const price = element('div', '', 'site-price');
          price.append(element('strong', money(selected.priceMinor)), element('small', 'Låst · Pris fra varekataloget'),
            element('u', (da ? 'Se ' : 'See ') + selected.name), element('u', da ? 'Se alle produkter' : 'See all products'));
          before.push(price);
        }
      } else if (name === 'grid') before.push(render => render('gallery'));
      else if (name === 'groups') before.push(() => {
        const box = fixed(name);
        const list = element('div', '', 'site-cards');
        for (const group of groups?.() ?? []) {
          if (!group.onHome) continue;
          const card = element('article');
          card.append(element('h3', group[locale].name), element('p', group[locale].text));
          list.append(card);
        }
        if (!list.childElementCount) list.append(element('p', 'Ingen produktgrupper er valgt til forsiden.'));
        const edit = element('a', 'Ret produktgrupperne');
        edit.href = '#butik/links/' + locale;
        box.append(list, edit);
        return box;
      });
      else if (name === 'scenes') {
        const scenes = element('section', '', 'site-scenes');
        if (profile.heroImage) scenes.append(photo(profile.heroImage, ''));
        const steps = element('div');
        const hint = element('small', 'Skriv kort, så teksten ikke dækker animationen på mobilen. Trinene følger filmen.', 'site-edit-hint');
        scenes.append(steps);
        before.push(render => {
          steps.replaceChildren(hint, ...profile.defaults.filter(b => b.page === page.id).map(scene => render(scene.slot)));
          return scenes;
        });
      } else if (name === 'catalogue') before.push(cards(name, products, true));
      else if (name === 'latest' && recent.length) before.push(cards(name, recent.slice(0,4)));
      else if (name === 'articles') before.push(cards(name, recent));
      else if (name === 'article') before.push(article());
      else if (['membership','signup','seller','packages'].includes(name)) {
        const box = fixed(name);
        const title = name === 'membership' ? profile.brand + (da ? ' Klub' : ' Club')
          : name === 'signup' ? da ? 'Nyhedsbrev' : 'Newsletter' : name === 'packages' ? da ? 'Pakker' : 'Packages' : 'Hvem står bag';
        const note = name === 'membership' ? club ? 'Klubfordele, priser og login styres af butikken.' : 'Klubben er slået fra.'
          : name === 'signup' ? newsletter ? 'Tilmelding og samtykke styres af butikken.' : 'Nyhedsbrevet er slået fra. Siden er ikke offentlig.'
          : name === 'packages' ? 'Pakkernes navne, tekster og rækkefølge rettes i backoffice.'
          : 'Butikkens registrerede firma- og kontaktoplysninger.';
        box.append(element('h2', title), element('p', note));
        before.push(box);
      }
    }
    const available = !(nameUnavailable(page.id)) && !(page.locales && !page.locales.includes(locale));
    function nameUnavailable(id) {
      return (id === 'newsletter' && !newsletter) || (id === 'club' && !club) || (id === 'article' && !recent.length);
    }
    const preview = available && roomDraftPreviewAllowed(profile.shopOrigin) ? () => {
      return roomDraftPreviewUrl(profile.shopOrigin, page.id, locale, page.id === 'article' ? articlePicker?.value : '');
    } : null;
    return {before, after, campaign, preview, articlePicker, standalone:page.standalone, daOnly:page.locales?.length === 1};
  }
  return {viewFor, restore, outline, pageFor};
}
