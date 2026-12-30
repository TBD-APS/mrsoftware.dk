// The shop's own front page and product page with the draft in them, in a frame on this address. Shoppy builds the page
// (vendor/shoppy/room-preview-v1, apps/storefront/cms/room-preview-contract.ts names the messages). The draft, its rules
// and every save stay here; the frame only shows what it is handed and says what staff pointed at.
export const shopPages = ['home', 'product'];
const address = '/cms/preview/';
const patience = 20_000;
const phone = 390, computer = 1280;

/**
 * `read` asks this address with a renewed session. `on` holds what the page's messages do, and `gone` runs when the page
 * cannot be shown, so the caller goes back to its own drawing of it.
 */
export function mountShopFrame({ read, on, gone }) {
  const area = document.getElementById('shop-live');
  const stage = area.querySelector('.shop-stage');
  const note = area.querySelector('.shop-stage-note');
  const panel = area.querySelector('aside');
  const width = document.querySelector('[data-shop-width]');
  const frame = document.createElement('iframe');
  frame.title = 'Butikkens side med kladden';
  // It never opens a window, sends a form or takes this page anywhere, whatever a component of the shop tries.
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  const parts = { hero: {}, modules: { blocks: [], slots: [], media: {}, fields: {}, sections: {} } };
  // `view` is the page the frame shows. It is empty while another one is on its way.
  let view = null, wanted = null, showing, broken = false, ready = false, starts = 0, scale = 1, sending = false, timer, noteTimer, tools = true;

  const say = (text, ms) => {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.hidden = !text;
    if (ms) noteTimer = setTimeout(() => say(''), ms);
  };
  const post = message => frame.contentWindow?.postMessage(message, location.origin);
  function send() {
    if (sending) return;
    sending = true;
    // One change can touch the hero, the sections and the width. They leave together.
    queueMicrotask(() => {
      sending = false;
      if (!ready || !view) return;
      const { hero, fields: heroFields = {} } = parts.hero;
      const { blocks, labels, slots, media, fields, sections } = parts.modules;
      const show = showing;
      showing = undefined;
      post({ type: 'draft', ...(show ? { show } : {}), draft: { ...view, tools, scale, ...(view.page === 'home' && hero ? { hero } : {}),
        layout: { blocks, ...(labels ? { labels } : {}) }, slots, media, sections,
        fields: { ...fields, ...(view.page === 'home' ? heroFields : {}) } } });
    });
  }
  function fail() {
    clearTimeout(timer);
    if (broken) return;
    broken = true;
    ready = false;
    frame.remove();
    gone();
  }
  function start() {
    ready = false;
    clearTimeout(timer);
    // A page that keeps leaving its address is not one to edit on.
    if (++starts > 4) return fail();
    say('Henter butikkens side…');
    timer = setTimeout(fail, patience);
    frame.src = address;
    if (!frame.isConnected) stage.append(frame);
  }
  frame.addEventListener('load', () => {
    if (broken || !frame.isConnected) return;
    let version;
    try { version = frame.contentDocument?.documentElement.dataset.roomPreview; } catch { /* another address */ }
    if (version === 'v1') return;
    // The shop's code left the page, which only some browsers let it stop. Put it back.
    if (ready) start();
    else fail();
  });
  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin || !event.data || broken) return;
    const { type, ...message } = event.data;
    if (type === 'ready') {
      ready = true;
      clearTimeout(timer);
      send();
    } else if (type === 'shown') say('');
    else if (type === 'blocked') say('Links, køb og tilmelding er slået fra her.', 4000);
    else if (view && ['text', 'picture', 'section'].includes(type)) on[type]?.(message);
  });

  // The shop lays itself out for the chosen width, and the whole page is shrunk to the room there is.
  function fit() {
    const { clientWidth, clientHeight } = stage;
    if (!clientWidth) return;
    const wide = width.value === 'phone' ? Math.min(phone, clientWidth) : Math.max(computer, clientWidth);
    const next = Math.min(1, clientWidth / wide);
    Object.assign(frame.style, { width: wide + 'px', height: clientHeight / next + 'px', transform: next < 1 ? 'scale(' + next + ')' : '',
      left: Math.max(0, (clientWidth - wide * next) / 2) + 'px' });
    if (next !== scale) { scale = next; send(); }
  }
  new ResizeObserver(fit).observe(stage);

  panel.querySelector('button').addEventListener('click', () => on.close());
  // The shop's answers and pictures are read with this session's cookie, which the API calls otherwise keep fresh.
  setInterval(() => { if (wanted && !document.hidden) void read(address).catch(() => {}); }, 120_000);

  let asked = 0;
  return {
    /** Shows a page, and says whether this frame shows it. The page itself may still be on its way. */
    open(next) {
      const shown = Boolean(next) && !broken && shopPages.includes(next.page);
      const moved = shown && (wanted?.page !== next.page || wanted.locale !== next.locale);
      wanted = shown ? next : null;
      document.body.toggleAttribute('data-live', shown);
      area.hidden = !shown;
      if (!shown) {
        view = null;
        return false;
      }
      if (!moved) return true;
      view = null;
      const turn = ++asked;
      say('Henter butikkens side…');
      void read(address).catch(() => null).then(answer => {
        if (turn !== asked || broken) return;
        if (!answer?.ok) return fail();
        view = next;
        if (frame.isConnected) return send();
        // A computer's page is too small to read on a phone.
        if (window.innerWidth < 700) {
          width.value = 'phone';
          width.dispatchEvent(new Event('change'));
        }
        start();
      });
      return true;
    },
    update(part, value) {
      parts[part] = value;
      if (value.tools !== undefined) tools = value.tools;
      send();
    },
    fit,
    /** Brings a section into view, once the page has the draft that holds it. */
    show(block) {
      showing = block;
      send();
    },
    say,
    /** The side panel holds the fields of one section. */
    panel(title, content) {
      panel.hidden = !title;
      panel.querySelector('h2').textContent = title ?? '';
      if (content && content.parentElement !== panel) panel.append(content);
    },
  };
}
