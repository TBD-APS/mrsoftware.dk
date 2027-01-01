import { mountVisualView, visualText } from './room-visual.js';
import { mountRoomModules } from './room-modules.js';
import { mountShopFrame, shopPages } from './shop-frame.js';
import { roomPreviewTextFields } from './site-preview.js';
import { incoming, outgoing, pageShop, shopLanguages as languages, showsDrafts } from './room-contract.js';
import { mountOpenBackoffice } from './open-backoffice.js';

const fieldPattern = /^cms_[2-9a-hjkmnp-tv-z]{8}$/;
const messages = {
  stale_installation: 'Siden er skiftet. Genindlæs, før du gemmer igen.',
  stale_version: 'Der er en nyere kladde. Genindlæs siden for at se den.',
  stale_catalogue: 'Felterne har ændret sig. Genindlæs siden, før du gemmer.',
  stale_revision: 'En anden version er udgivet. Genindlæs siden.',
  forbidden: 'Din konto kan ikke redigere denne tekst.',
  feature_disabled: 'Udgivelse er slukket.',
  invalid_transition: 'Den tekst er allerede den udgivne.',
  sign_in_required: 'Log ind for at se kladden.',
  request_too_large: 'Teksten er for lang. Gør den kortere, og gem igen.',
  unknown_operation: 'Oversættelse er ikke slået til endnu.',
  translation_unavailable: 'Oversættelsen svarer ikke lige nu. Prøv igen om lidt.',
  translation_timeout: 'Oversættelsen tog for lang tid. Prøv igen.',
};

export function roomTexts(record) {
  const saved = record?.draft?.content?.catalogueVersion === record?.catalogueVersion ? record.draft.content : null;
  return (Array.isArray(record?.fields) ? record.fields : []).flatMap(field => {
    if (field?.kind !== 'plain' || !fieldPattern.test(field.id || '')) return [];
    const maxLength = Number.isInteger(field.maxLength) && field.maxLength > 0 && field.maxLength <= 1200 ? field.maxLength : 1200;
    const label = typeof field.label === 'string' && field.label.trim() ? field.label.trim() : 'Tekst';
    return [{
      id: field.id, label, maxLength,
      values: Object.fromEntries(languages.map(([locale]) => {
        const draft = saved?.[locale]?.fields?.[field.id]?.text;
        const fallback = field.defaults?.[locale]?.text;
        return [locale, typeof draft === 'string' ? draft : typeof fallback === 'string' ? fallback : ''];
      })),
    }];
  });
}

export function roomDraftContent(catalogueVersion, texts, values) {
  const content = { schemaVersion: 'v2', catalogueVersion };
  for (const [locale] of languages) {
    content[locale] = { fields: {} };
    for (const text of texts) content[locale].fields[text.id] = { kind: 'plain', text: String(values?.[text.id]?.[locale] ?? '') };
  }
  return content;
}

// The hosted catalogue edits the headline and the lead. The storefront owns the other hero lines. The action stays inert.
const revisionId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const isRevision = value => typeof value === 'string' && revisionId.test(value) && value !== '00000000-0000-0000-0000-000000000000';
const roomHeroFields = pageShop.text;

export function roomPreviewCopy(texts, values, locale) {
  const typed = id => {
    const value = values?.[id]?.[locale];
    if (typeof value === 'string') return value;
    const field = Array.isArray(texts) ? texts.find(item => item.id === id) : undefined;
    const fallback = field?.values?.[locale];
    return typeof fallback === 'string' ? fallback : '';
  };
  const fixed = pageShop.hero?.[locale] ?? pageShop.hero?.da;
  return {
    eyebrow: fixed?.eyebrow ?? '',
    headline: typed(roomHeroFields.headline),
    lead: typed(roomHeroFields.lead),
    body: fixed?.body ?? '',
    action: fixed?.action ?? '',
  };
}

// Argos translates the Danish text that is filled in. A field with no Danish text keeps its English text.
export function roomTranslationRequest(texts, values) {
  const ids = (Array.isArray(texts) ? texts : []).map(text => text.id).filter(id => (values?.[id]?.da ?? '').trim());
  return { ids, body: { from: 'da', to: 'en', texts: ids.map(id => values[id].da) } };
}

// An answer counts only while the Danish text it was asked for is still the text on screen.
export function applyRoomTranslation(request, values, answer) {
  const translations = answer?.translations;
  if (answer?.from !== 'da' || answer?.to !== 'en' || !Array.isArray(translations) ||
      translations.length !== request.ids.length || translations.some(text => typeof text !== 'string' || !text.trim())) return null;
  if (request.ids.some((id, index) => values?.[id]?.da !== request.body.texts[index])) return null;
  const next = Object.fromEntries(Object.entries(values).map(([id, row]) => [id, { ...row }]));
  request.ids.forEach((id, index) => { next[id].en = translations[index]; });
  return next;
}

export function roomDraftRevision(record) {
  const id = record?.draft?.info?.id;
  return isRevision(id) ? id : null;
}

// The last publication has to be the current one. The revision before it is
// the one Fortryd can restore. A rollback hides the button until the next publish.
export function roomRollbackTarget(record) {
  const current = isRevision(record?.publishedRevision) ? record.publishedRevision : null;
  if (!current || !Array.isArray(record?.audit)) return null;
  const released = [];
  for (const item of record.audit) {
    if ((item?.action === 'publish' || item?.action === 'rollback') && isRevision(item.revision))
      released.push({ action: item.action, revision: item.revision });
  }
  const last = released.at(-1);
  if (!last || last.action !== 'publish' || last.revision !== current) return null;
  for (let index = released.length - 2; index >= 0; index -= 1) {
    if (released[index].revision !== current) return released[index].revision;
  }
  return null;
}

export function rememberRoomRelease(record, action, receipt) {
  const publishedRevision = isRevision(receipt?.publishedRevision) ? receipt.publishedRevision : record?.publishedRevision;
  const audit = Array.isArray(record?.audit) ? record.audit.slice() : [];
  if (isRevision(publishedRevision)) audit.push({ action, revision: publishedRevision });
  return {
    ...record,
    audit,
    publishedRevision,
    version: isRevision(receipt?.version) ? receipt.version : record?.version,
  };
}

const transientReadStatus = new Set([502, 503, 504, 520, 521, 522, 523, 524, 530]);

// A translate request that never settles must not leave the editor locked. Cloudflare ends an answer
// after 100 s, so the editor gives up a little later.
export const translationWaitMs = 105_000;

// The access-token cookie can expire while the editor is open. Share one renewal between
// simultaneous calls, and use a Web Lock so tabs do not consume the refresh token together.
let roomSessionRenewal;

function renewRoomSession(fetcher = fetch) {
  roomSessionRenewal ??= (async () => {
    const renew = async () => {
      const response = await fetcher('/auth/room-cms/refresh', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: { 'X-Requested-With': 'MRSoftware' }, signal: AbortSignal.timeout(15_000),
      });
      return response.status === 204;
    };
    try {
      return await (globalThis.navigator?.locks
        ? globalThis.navigator.locks.request('the-room-cms-session', renew)
        : renew());
    } catch { return false; }
    finally { roomSessionRenewal = undefined; }
  })();
  return roomSessionRenewal;
}

async function roomSessionFetch(path, init, fetcher = fetch) {
  const request = () => fetcher(path, { credentials: 'same-origin', ...init });
  const response = await request();
  if (response.status !== 401 || !await renewRoomSession(fetcher)) return response;
  return request();
}

// A draft picture comes back as bytes, so it never gets an address that could be shared or cached.
export async function roomMediaRequest(body, fetcher = fetch) {
  const path = body.preset ? 'room-site-picture' : body.source ? 'room-product-picture' : 'room-media-preview';
  const response = await roomSessionFetch('/api/cms/room/' + path, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MRSoftware' }, body: JSON.stringify(body),
  }, fetcher);
  if (!response.ok) throw new Error('media_unavailable');
  return response.blob();
}

// A CMS that has just started answers again after about half a minute. Until then the origin answers 503
// after its own six seconds, so the first read starts new tries for up to 90 seconds. A failed connection,
// which is also how a blocked redirect ends, gets one quick retry only.
export const openWaitMs = 90_000;
const openPauses = [400, 1000, 2000, 3000, 5000];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function roomCmsRequest(operation, body, fetcher = fetch, { timeout, timeoutCode = 'platform_unavailable',
  onWait, pause = sleep, now = Date.now } = {}) {
  async function send() {
    const limit = timeout ? new AbortController() : null;
    const timer = limit && setTimeout(() => limit.abort(), timeout);
    let response;
    let result = null;
    try {
      try {
        response = await roomSessionFetch('/api/cms/room/' + operation, {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'MRSoftware' },
          body: JSON.stringify(body), signal: limit?.signal,
        }, fetcher);
      } catch (issue) {
        if (limit?.signal.aborted) throw new Error(timeoutCode);
        if (operation === 'open' && issue instanceof TypeError)
          throw Object.assign(new Error('platform_unavailable'), { retryOpen: true });
        throw issue;
      }
      try { result = await response.json(); } catch { result = null; }
      if (limit?.signal.aborted) throw new Error(timeoutCode);
    } finally { clearTimeout(timer); }
    if (!response.ok) {
      const code = result?.error?.code || 'platform_unavailable';
      const starting = operation === 'open' && code === 'platform_unavailable' && transientReadStatus.has(response.status);
      throw Object.assign(new Error(code), { retryOpen: starting, starting });
    }
    return result;
  }

  const started = now();
  for (let attempt = 0; ; attempt += 1) {
    try { return await send(); }
    catch (issue) {
      const wait = openPauses[Math.min(attempt, openPauses.length - 1)];
      const waiting = issue.starting && now() - started + wait < openWaitMs;
      if (operation !== 'open' || !issue.retryOpen || !(waiting || attempt === 0)) throw issue;
      // The initial open is read-only. Save, publish and rollback are never replayed here.
      if (issue.starting) onWait?.();
      await pause(wait);
    }
  }
}


// The native Room browser is the deployed editor; keep candidate text separate
// from both its actual bilingual hero and modules/publication controls.
const candidateIds = Object.values(roomHeroFields);
const candidateSha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const candidatePlain = (value, limit=1200) => typeof value === 'string' && value.trim() && value.length <= limit &&
  !/[<>\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value);
function readCandidate(value, source, locale, durable) {
  if (value?.reviewOnly !== true || value.reviewRequired !== true) throw new Error('platform_unavailable');
  if (durable && value.version === null && value.draft === null && value.stale === false)
    return {version:null, revision:null, stale:false, fields:null};
  const data = durable ? value.draft?.content : value;
  if (!data || data.catalogueVersion !== source.context.catalogueVersion || data.locale !== locale || !isRevision(data.providerJobId) ||
      !Array.isArray(data.fields) || data.fields.length !== candidateIds.length) throw new Error('platform_unavailable');
  if (durable) {
    if (!isRevision(value.version) || !isRevision(value.draft?.id) || typeof value.stale !== 'boolean' ||
        !isRevision(data.sourceVersion) || !isRevision(data.sourceRevision) || data.translator !== 'argos' ||
        ![data.policyVersion, data.providerRequestSha256, data.providerResultSha256, data.rawProposalSha256].every(candidateSha) ||
        (!value.stale && (data.sourceVersion !== source.version || data.sourceRevision !== source.revision))) throw new Error('platform_unavailable');
  } else if (data.document !== pageShop.document || data.expectedVersion !== source.version || data.sourceRevision !== source.revision ||
      data.sourceLocale !== 'en' || data.provider !== 'argos' || !candidateSha(data.requestSha256) || !candidateSha(data.resultSha256))
    throw new Error('platform_unavailable');
  const fields = Object.fromEntries(candidateIds.map(id => {
    const matching = data.fields.filter(field => field?.fieldId === id);
    const field = matching[0];
    const raw = durable ? field?.raw : field?.proposal;
    const edited = durable ? field?.edited : raw;
    if (matching.length !== 1 || !candidateSha(field.sourceSha256) || typeof raw !== 'string' || !raw.trim() || raw.length > 1200 ||
        // Raw provider evidence is displayed as text, never submitted as edited copy.
        (durable && (typeof edited !== 'string' || !edited.trim() || edited.length > 1200)) ||
        (!durable && (field.sourceDa !== source.values[id].da || field.sourceEn !== source.values[id].en))) throw new Error('platform_unavailable');
    return [id,{raw,edited}];
  }));
  return {version:durable?value.version:null, revision:durable?value.draft.id:null, stale:durable&&value.stale, fields};
}

function mountLocaleReview(root, { source, allowed, request }) {
  const get = name => root.querySelector('[data-locale-review-' + name + ']');
  const language=get('language'), status=get('status'), propose=get('propose'), reload=get('reload'),
    fields=get('fields'), preview=get('preview'), save=get('save');
  let active=null, generation=0, mode='loading', busy=false, state=null, pending=null;
  function controls() {
    language.disabled=busy;
    propose.disabled=busy || !['durable','proposal'].includes(mode);
    propose.textContent=busy?'Arbejder…':mode==='durable'?'Foreslå og gem privat':'Foreslå oversættelse';
    reload.hidden=mode!=='failed';
    save.hidden=mode!=='durable'||!state?.fields;
    save.disabled=busy||state?.stale||!state?.fields||!candidateIds.every(id=>candidatePlain(state.fields[id].edited));
    for (const input of fields.querySelectorAll('textarea')) input.disabled=busy||state?.stale;
  }
  function paint() {
    preview.hidden=!state?.fields;
    if(state?.fields) {
      preview.lang=language.value;
      preview.querySelector('h3').textContent=state.fields[roomHeroFields.headline].edited;
      preview.querySelector('p').textContent=state.fields[roomHeroFields.lead].edited;
    }
    controls();
  }
  function render(current) {
    fields.replaceChildren();
    if(state?.fields) for(const id of candidateIds) {
      const spec=current.texts.find(text=>text.id===id);
      const group=document.createElement('fieldset'), legend=document.createElement('legend');
      legend.textContent=spec.label; group.append(legend);
      if(!state.stale) for(const [code,label] of languages) {
        const line=document.createElement('p');line.textContent=label+': '+current.values[id][code];group.append(line);
      }
      const raw=document.createElement('p'); raw.lang=language.value;raw.textContent='Oprindeligt maskinforslag: '+state.fields[id].raw;group.append(raw);
      const label=document.createElement('label');label.textContent=spec.label+' · Privat rettelse';
      const input=document.createElement('textarea');input.lang=language.value;input.maxLength=spec.maxLength;input.value=state.fields[id].edited;
      input.addEventListener('input',()=>{state.fields[id].edited=input.value;paint();}); label.append(input);group.append(label);fields.append(group);
    }
    paint();
  }
  async function load(current, ticket) {
    try {
      const result=await request('locale-review-read',{context:current.context,locale:language.value});
      if(ticket!==generation)return;
      state=readCandidate(result,current,language.value,true);mode='durable';
      status.textContent=state.stale?'Kildeteksten er ændret. Foreslå igen før rettelse.':state.fields?'Den private sprogkladde er åbnet. Den kræver stadig gennemgang.':'Opret et privat maskinforslag.';
    } catch(error) {
      if(ticket!==generation)return;
      mode=error.message==='unknown_operation'?'proposal':'failed';
      status.textContent=mode==='proposal'?'Privat gemning er ikke aktiv endnu. Forslag og rettelser gemmes ikke.':messages[error.message]||'Sprogkladden kunne ikke åbnes.';
    } finally { if(ticket===generation){busy=false;render(current);} }
  }
  function sync(force=false) {
    root.hidden=!allowed();
    const current=source();
    const signature=current?JSON.stringify([current.context,current.version,current.revision,language.value]):null;
    // Toggling visibility must not invalidate an in-flight reply or a pending retry.
    // A genuinely changed source or selected language still invalidates the old review.
    if(active===signature&&(!force||busy||pending))return;
    if(!root.open&&active===null)return;
    active=root.open?signature:null; const ticket=++generation;
    busy=false;state=null;pending=null;mode='loading';fields.replaceChildren();preview.hidden=true;
    if(!active){status.textContent='Gem dansk og engelsk først.';controls();return;}
    busy=true;status.textContent='Åbner sprogkladde…';controls();void load(current,ticket);
  }
  async function change(edit=false) {
    const current=source();if(!current||busy||!active||!['durable','proposal'].includes(mode))return;
    const ticket=generation, locale=language.value;
    let body={context:current.context,locale,expectedVersion:current.version,revision:current.revision};
    const operation=mode==='proposal'?'locale-proposal':edit?'locale-review-edit':'locale-review-record';
    if(mode==='durable') {
      if(edit) {
        if(state?.stale||!candidateIds.every(id=>candidatePlain(state.fields?.[id]?.edited)))return;
        body={context:current.context,locale,expectedReviewVersion:state.version,reviewRevision:state.revision,
          edited:Object.fromEntries(candidateIds.map(id=>[id,state.fields[id].edited]))};
      } else body.expectedReviewVersion=state.version;
      const fingerprint=JSON.stringify([operation,body]);
      if(pending?.fingerprint!==fingerprint)pending={fingerprint,key:crypto.randomUUID()};
      body={...body,key:pending.key};
    }
    busy=true;status.textContent='Arbejder…';controls();
    try {
      const reply=await request(operation,body);
      if(ticket!==generation)return;
      if(mode==='proposal'){state=readCandidate(reply,current,locale,false);status.textContent='Maskinforslag modtaget. Det er ikke gemt.';}
      else {
        if(!isRevision(reply?.version)||!isRevision(reply?.revision)||reply.sourceRevision!==current.revision)throw new Error('platform_unavailable');
        const opened=readCandidate(await request('locale-review-read',{context:current.context,locale}),current,locale,true);
        if(ticket!==generation)return;
        if(opened.version!==reply.version||opened.revision!==reply.revision||opened.stale)throw new Error('stale_version');
        state=opened;pending=null;status.textContent=edit?'Privat rettelse gemt. Intet er udgivet.':'Maskinforslaget er gemt privat. Det kræver sproglig gennemgang.';
      }
    } catch(error) {if(ticket===generation)status.textContent=messages[error.message]||'Gemningen kunne ikke bekræftes. Prøv igen eller åbn kladden igen.';}
    finally {if(ticket===generation){busy=false;render(current);}}
  }
  root.addEventListener('toggle',()=>{if(root.open)sync(true);});language.addEventListener('change',()=>sync());reload.addEventListener('click',()=>sync(true));
  propose.addEventListener('click',()=>void change());save.addEventListener('click',()=>void change(true));
  return {sync};
}


function boot() {
  let installation = null;
  try { installation = JSON.parse(document.body.dataset.roomInstallation ?? 'null'); } catch { installation = null; }
  mountOpenBackoffice(document.getElementById('open-backoffice'), { name: pageShop.brand, installation });
  const form = document.getElementById('cms-draft');
  const fields = document.getElementById('cms-fields');
  const status = document.getElementById('cms-status');
  const failure = document.getElementById('cms-error');
  const signIn = document.getElementById('cms-signin');
  const save = document.getElementById('cms-save');
  const publish = document.getElementById('cms-publish');
  const rollback = document.getElementById('cms-rollback');
  const translate = document.getElementById('cms-translate');
  const preview = document.getElementById('cms-preview');
  const main = document.getElementById('main');
  let textBusy = false;
  let view, live = false, shop, context, record, texts = [], canEdit = false, canPublish = false, pendingDraft, pendingRelease;

  function fail(code, fallback = 'Kladden kunne ikke hentes eller gemmes. Prøv igen om lidt.') {
    failure.hidden = false;
    failure.textContent = messages[code] || fallback;
    signIn.hidden = code !== 'sign_in_required';
    status.textContent = '';
    failure.scrollIntoView({ block: 'nearest' });
  }

  function report(text) {
    status.textContent = text;
    status.scrollIntoView({ block: 'nearest' });
  }

  const call = async (operation, body) => incoming(await roomCmsRequest(operation, outgoing(body), fetch,
    operation.startsWith('room-modules-') ? { timeout: 30_000 } : {}));

  function currentValues() {
    return Object.fromEntries(texts.map(text => [text.id, Object.fromEntries(languages.map(([locale]) => {
      const input = form.querySelector(`[data-field="${text.id}"][data-locale="${locale}"]`);
      return [locale, input?.value ?? ''];
    }))]));
  }

  function draftContent() {
    return roomDraftContent(context.catalogueVersion, texts, currentValues());
  }

  function dirty() {
    const saved = record?.draft?.content?.catalogueVersion === record?.catalogueVersion ? record.draft.content : null;
    if (!saved) return true;
    return texts.some(text => languages.some(([locale]) => {
      const stored = saved[locale]?.fields?.[text.id]?.text;
      return currentValues()[text.id][locale] !== (typeof stored === 'string' ? stored : '');
    }));
  }

  // The front page's two texts, as the shop's own page takes them.
  function heroPart() {
    const input = id => view && form.querySelector(`[data-field="${id}"][data-locale="${view.locale}"]`);
    const hero = roomPreviewTextFields(id => input(id)?.value), copy = {};
    if (canEdit && !textBusy) for (const [part, value] of Object.entries(hero)) {
      const id = roomHeroFields[part], field = texts.find(text => text.id === id), source = input(id);
      if (!field || !source) continue;
      copy['hero ' + part] = { value, label: field.label, max: source.maxLength, line: true };
    }
    return { hero, fields: copy };
  }

  function paint() {
    if (live) return shop.update('hero', heroPart());
    const values = currentValues();
    for (const [locale] of languages) {
      const copy = roomPreviewCopy(texts, values, locale);
      for (const part of Object.keys(copy)) {
        const node = preview.querySelector(`[data-preview="${part}"][data-locale="${locale}"]`);
        if (!node) continue;
        const field = view?.page === 'home' && view.locale === locale && texts.find(item => item.id === roomHeroFields[part]);
        if (field) {
          const source = form.querySelector(`[data-field="${field.id}"][data-locale="${locale}"]`);
          // Updating the other language must not replace the field being edited.
          const editor = node.querySelector('.shop-text') ?? visualText(node, source, field.label);
          if (editor.value !== source.value) editor.value = source.value;
          editor.disabled = textBusy;
        } else node.textContent = copy[part];
      }
    }
  }

  function activate(locale) {
    for (const hero of preview.querySelectorAll('.hero')) hero.classList.toggle('is-active', hero.lang === locale);
  }

  let canReviewLocales = false;
  const localeReview=mountLocaleReview(document.getElementById('room-locale-review'), {
    allowed:()=>canReviewLocales, source:()=>canReviewLocales&&isRevision(record?.version)&&roomDraftRevision(record)&&!dirty()&&
      candidateIds.every(id=>texts.some(text=>text.id===id)) ? {context,version:record.version,revision:roomDraftRevision(record),texts,values:currentValues()} : null,
    request:(operation,body)=>roomCmsRequest(operation,body,fetch,{timeout:translationWaitMs,timeoutCode:'translation_timeout'}),
  });

  function refreshRelease() {
    localeReview.sync();
    const revision = roomDraftRevision(record);
    const same = Boolean(revision) && revision === record?.publishedRevision;
    publish.hidden = !canPublish;
    publish.disabled = !canPublish || (dirty() && !canEdit) || (!dirty() && (!revision || same));
    const target = canPublish ? roomRollbackTarget(record) : null;
    rollback.hidden = !target;
    rollback.disabled = !target;
  }

  function setBusy(busy) {
    textBusy = busy;
    if (live) paint();
    main.setAttribute('aria-busy', busy ? 'true' : 'false');
    for (const input of main.querySelectorAll('#cms-fields textarea, #cms-preview .shop-text')) input.disabled = busy || !canEdit;
    if (busy) {
      save.disabled = true;
      publish.disabled = true;
      rollback.disabled = true;
      translate.disabled = true;
      return;
    }
    save.disabled = !canEdit;
    translate.disabled = !canEdit;
    refreshRelease();
  }

  function show(info) {
    context = info.context;
    record = info.record;
    canEdit = info.canEdit === true;
    // The Room broker grants private locale review only to the owner. Draft editing alone is insufficient.
    canReviewLocales = canEdit && info.canReviewLocales === true;
    canPublish = info.canPublish === true;
    const simple = document.getElementById('shop-simple');
    const on = {
      text: ({ field, value }) => {
        const [block, part] = String(field).split(' ');
        if (block !== 'hero') return modules.live.text(field, value);
        const input = view && Object.hasOwn(roomHeroFields, part) &&
          form.querySelector(`[data-field="${roomHeroFields[part]}"][data-locale="${view.locale}"]`);
        if (!input || input.disabled || typeof value !== 'string') return;
        input.value = value.slice(0, input.maxLength);
        input.dispatchEvent(new Event('input'));
      },
      picture: message => modules.live.picture(message),
      section: message => modules.live.section(message),
      close: () => modules.live.close(),
    };
    const real = document.getElementById('room-real-edit');
    let realEdit = false;
    function look(next) {
      view = next;
      const supports = !!view && shopPages.includes(view.page) && canEdit && showsDrafts();
      if (!supports) realEdit = false;
      real.hidden = !supports;
      real.textContent = realEdit ? 'Forenklet editor' : 'Redigér på rigtig side';
      real.setAttribute('aria-pressed',String(realEdit));
      live = Boolean(shop?.open(realEdit ? view : null));
      if (view) activate(view.locale);
      paint();
      modules.setView(view, live);
    }
    real.addEventListener('click', () => { realEdit = !realEdit; simple.hidden = true; look(view); });
    if (canEdit) shop = mountShopFrame({ on,
      gone: () => {
        realEdit = false;
        simple.textContent = 'Butikkens egen side kan ikke vises lige nu. Her er en forenklet visning, hvor du kan rette det samme. Du kan prøve igen med “Redigér på rigtig side”.';
        simple.hidden = false;
        look(view);
      } });
    const modules = mountRoomModules(document.getElementById('room-modules'), { context, canEdit, canPublish, call, loadMedia: roomMediaRequest, shop });
    function enableView() {
      if (canEdit) mountVisualView(look, value => {
        modules.setWidth(value);
        shop.fit();
      });
    }
    texts = roomTexts(record);
    fields.replaceChildren();
    if (!texts.length) {
      enableView();
      status.textContent = 'Der er ingen tekst at redigere.';
      form.hidden = true;
      preview.hidden = true;
      publish.hidden = true;
      rollback.hidden = true;
      return;
    }
    for (const text of texts) {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = text.label;
      group.append(legend);
      for (const [locale, language] of languages) {
        const label = document.createElement('label');
        label.textContent = pageShop.danishOnly ? 'Tekst' : language;
        const input = document.createElement('textarea');
        input.maxLength = text.maxLength;
        input.lang = locale;
        input.dataset.field = text.id;
        input.dataset.locale = locale;
        input.value = text.values[locale];
        input.disabled = !canEdit;
        input.addEventListener('focus', () => activate(locale));
        input.addEventListener('input', () => {
          activate(view?.locale ?? locale);
          if (view) status.textContent = dirty() ? 'Forsideteksten er ikke gemt endnu.' : '';
          paint();
          refreshRelease();
        });
        label.append(input);
        group.append(label);
      }
      fields.append(group);
    }
    save.disabled = !canEdit;
    translate.hidden = !canEdit || Boolean(pageShop.danishOnly);
    translate.disabled = !canEdit;
    form.hidden = false;
    preview.hidden = false;
    activate('da');
    paint();
    refreshRelease();
    enableView();
    status.textContent = canEdit ? '' : 'Du kan se teksten, men ikke gemme den.';
    failure.hidden = true;
    signIn.hidden = true;
  }

  async function saveDraft() {
    const content = draftContent();
    const signature = JSON.stringify(content);
    if (pendingDraft?.signature !== signature) pendingDraft = { signature, id: crypto.randomUUID() };
    const saved = pendingDraft.result ?? await call('draft', {
      context, document: pageShop.document, content, expectedVersion: record.version, idempotencyKey: pendingDraft.id,
    });
    if (!isRevision(saved?.version) || !isRevision(saved?.revision)) throw new Error('platform_unavailable');
    pendingDraft.result = saved;
    record = { ...record, version: saved.version, draft: { ...(record.draft ?? {}), info: { id: saved.revision }, content } };
    pendingDraft = null;
    return saved;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!context || !record || save.disabled || main.getAttribute('aria-busy') === 'true') return;
    setBusy(true);
    report('Gemmer…');
    failure.hidden = true;
    try {
      await saveDraft();
      report('Gemt. Den udgivne tekst er uændret.');
    } catch (error) {
      fail(error.message);
    } finally {
      setBusy(false);
    }
  });

  translate.addEventListener('click', async () => {
    if (!context || !record || translate.hidden || translate.disabled || main.getAttribute('aria-busy') === 'true') return;
    const request = roomTranslationRequest(texts, currentValues());
    if (!request.ids.length) {
      fail('', 'Skriv den danske tekst først.');
      return;
    }
    setBusy(true);
    report('Oversætter til engelsk… Første gang kan det tage op til et minut.');
    failure.hidden = true;
    try {
      const answer = await roomCmsRequest('translate', { context, document: pageShop.document, ...request.body }, fetch,
        { timeout: translationWaitMs, timeoutCode: 'translation_timeout' });
      const next = applyRoomTranslation(request, currentValues(), answer);
      if (!next) throw new Error('translation_unavailable');
      for (const id of request.ids) {
        const input = form.querySelector(`[data-field="${id}"][data-locale="en"]`);
        if (input) input.value = next[id].en;
      }
      activate(view?.locale ?? 'en');
      paint();
      const tooLong = texts.some(text => next[text.id].en.length > text.maxLength);
      report(tooLong ? 'Oversat, men en engelsk tekst er længere end feltet tillader. Gør den kortere, før du gemmer.'
        : 'Oversat. Læs den engelske tekst igennem, og gem kladden.');
    } catch (error) {
      fail(error.message, 'Oversættelsen svarer ikke lige nu. Prøv igen om lidt.');
    } finally {
      setBusy(false);
    }
  });

  publish.addEventListener('click', async () => {
    if (!context || !record || publish.hidden || publish.disabled || main.getAttribute('aria-busy') === 'true') return;
    setBusy(true);
    report(dirty() ? 'Gemmer…' : 'Udgiver…');
    failure.hidden = true;
    try {
      if (dirty()) {
        await saveDraft();
        report('Udgiver…');
      }
      const revision = roomDraftRevision(record);
      if (!revision) throw new Error('platform_unavailable');
      if (pendingRelease?.action !== 'publish' || pendingRelease.signature !== revision)
        pendingRelease = { action: 'publish', signature: revision, id: crypto.randomUUID() };
      const receipt = pendingRelease.result ?? await call('publish-room', {
        context, document: pageShop.document, expectedVersion: record.version, revision,
        idempotencyKey: pendingRelease.id, confirmed: true,
      });
      if (!isRevision(receipt?.version) || receipt.revision !== revision || receipt.publishedRevision !== revision)
        throw new Error('platform_unavailable');
      pendingRelease.result = receipt;
      record = rememberRoomRelease(record, 'publish', receipt);
      pendingRelease = null;
      report('Udgivet. Butikken kan hente teksten.');
    } catch (error) {
      fail(error.message);
    } finally {
      setBusy(false);
    }
  });

  rollback.addEventListener('click', async () => {
    const target = roomRollbackTarget(record);
    if (!context || !record || !target || rollback.hidden || main.getAttribute('aria-busy') === 'true') return;
    const signature = record.publishedRevision + ':' + target;
    setBusy(true);
    report('Fortryder udgivelsen…');
    failure.hidden = true;
    try {
      if (pendingRelease?.action !== 'rollback' || pendingRelease.signature !== signature)
        pendingRelease = { action: 'rollback', signature, id: crypto.randomUUID() };
      const receipt = pendingRelease.result ?? await call('rollback-room', {
        context, document: pageShop.document, expectedVersion: record.version, revision: target,
        expectedPublishedRevision: record.publishedRevision, idempotencyKey: pendingRelease.id, confirmed: true,
      });
      if (!isRevision(receipt?.version) || receipt.revision !== target || receipt.publishedRevision !== target)
        throw new Error('platform_unavailable');
      pendingRelease.result = receipt;
      record = rememberRoomRelease(record, 'rollback', receipt);
      pendingRelease = null;
      report('Udgivelsen er fortrudt. Kladden på skærmen er uændret.');
    } catch (error) {
      fail(error.message);
    } finally {
      setBusy(false);
    }
  });

  main.setAttribute('aria-busy', 'true');
  const starting = () => { status.textContent = 'Editoren starter op. Det tager som regel under et minut.'; };
  roomCmsRequest('open', {}, fetch, { onWait: starting }).then(info => show(incoming(info)))
    .catch(error => fail(error.message, 'Kladden kunne ikke hentes. Genindlæs siden for at prøve igen.'))
    .finally(() => main.setAttribute('aria-busy', 'false'));
}

if (typeof document !== 'undefined') boot();
