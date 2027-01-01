import { homepageFields } from './azure-homepage-fields.mjs';

// A fixed, corporate-only browser protocol. Draft text never goes to the public
// server, URL, storage, network, or a sibling shop. The fragment is a fresh frame nonce.
export const corporateEditorOrigin = 'https://cms.mrsoftware.dk';
export const corporatePreviewOrigin = 'https://mrsoftware.dk';
export const corporatePreviewPath = '/cms-preview/';
export const corporatePreviewCatalogue = '1f230df2060865730dbde713a8176cc767e398c6b107e86c99ca7f6ca27b9f4b';
export const corporatePreviewSources = Object.freeze(['published','bundled','stale','unavailable']);
export const corporatePreviewFields = homepageFields.map(({id,label,maxLength}) => ({id,label,maxLength}));
export const previewUuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const exact = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value,name));
export function corporatePreviewUrl(locale, nonce) {
  return ['da','en'].includes(locale) && previewUuid(nonce) ? corporatePreviewOrigin + corporatePreviewPath + locale + '/#' + nonce : null;
}
export function corporatePreviewPeer(event, frame) {
  return Boolean(frame && event.origin === corporatePreviewOrigin && event.source === frame);
}
export function corporatePreviewSignal(message, session, types) {
  if (!message || !session || !types.includes(message.type) || message.nonce !== session.nonce ||
      message.locale !== session.locale || message.protocol !== 1) return false;
  if (message.type === 'mr-preview-ready') return exact(message,['type','protocol','nonce','locale','source']) && corporatePreviewSources.includes(message.source);
  const keys=['type','protocol','nonce','locale','version','sequence'];
  if (message.version !== session.version || message.sequence !== session.sequence) return false;
  return message.type === 'mr-preview-select'
    ? exact(message,[...keys,'id']) && corporatePreviewFields.some(field=>field.id===message.id)
    : exact(message,keys);
}
export function corporateDraftMessage(session, values, selected) {
  if (!session || !previewUuid(session.nonce) || !(session.version===null || previewUuid(session.version)) || !['da','en'].includes(session.locale) ||
      !Number.isSafeInteger(session.sequence) || session.sequence<1 || !exact(values,corporatePreviewFields.map(f=>f.id)) ||
      !corporatePreviewFields.every(({id,maxLength})=>typeof values[id]==='string' && values[id].length<=maxLength) ||
      (selected!==null && !corporatePreviewFields.some(f=>f.id===selected))) return null;
  return {type:'mr-preview-draft',protocol:1,nonce:session.nonce,locale:session.locale,version:session.version,
    sequence:session.sequence,catalogueVersion:corporatePreviewCatalogue,fields:values,selected};
}

// Serialized as the only script served on the dedicated inert public frame.
// This function must not close over imports; it receives only the non-secret checked field contract.
function mountCorporatePreview(config) {
  const uuid = value => typeof value==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
  const exact = (value, keys) => value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
  const locale=document.documentElement.lang, nonce=location.hash.slice(1);
  if (window.parent===window || location.origin!==config.previewOrigin || !['da','en'].includes(locale) ||
      location.pathname!==config.path+locale+'/' || location.search || !uuid(nonce)) return;
  const source=document.querySelector('meta[name="mr-preview-source"]')?.content;
  if(!config.sources.includes(source))return;
  const controls=[...document.querySelectorAll('[data-cms-id]')];
  const specs=new Map(config.fields.map(f=>[f.id,f]));
  if (controls.some(node=>!specs.has(node.dataset.cmsId)) || [...specs.keys()].some(id=>!controls.some(node=>node.dataset.cmsId===id))) return;
  const originals=new Map(controls.map(node=>[node,{text:node.textContent,nodes:[...node.childNodes].map(n=>n.cloneNode(true))}]));
  let current=null;
  const reply=(type, extra={})=>parent.postMessage({type,protocol:1,nonce,locale,...extra},config.editorOrigin);
  // The frame cannot navigate, submit, or start a tracking session, even on a click outside an editable field.
  document.addEventListener('submit', event=>event.preventDefault(), true);
  document.addEventListener('click', event=>{if(event.target.closest('a[href]'))event.preventDefault();},true);
  for(const node of controls){
    node.setAttribute('role','button'); node.tabIndex=0; node.setAttribute('aria-pressed','false');
    node.setAttribute('aria-label',specs.get(node.dataset.cmsId).label+': '+node.textContent);
    const select=event=>{
      event.preventDefault(); event.stopPropagation();
      if(current)reply('mr-preview-select',{version:current.version,sequence:current.sequence,id:node.dataset.cmsId});
    };
    node.addEventListener('click',select); node.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key))select(event);});
  }
  window.addEventListener('message', event=>{
    const m=event.data;
    if(event.source!==parent || event.origin!==config.editorOrigin ||
       !exact(m,['type','protocol','nonce','locale','version','sequence','catalogueVersion','fields','selected']) ||
       m.type!=='mr-preview-draft' || m.protocol!==1 || m.nonce!==nonce || m.locale!==locale ||
       m.catalogueVersion!==config.catalogue || !(m.version===null || uuid(m.version)) || !Number.isSafeInteger(m.sequence) || m.sequence<1 ||
       (current&&m.sequence<=current.sequence) || !exact(m.fields,[...specs.keys()]) ||
       ![...specs.values()].every(f=>typeof m.fields[f.id]==='string'&&m.fields[f.id].length<=f.maxLength) ||
       (m.selected!==null&&!specs.has(m.selected))) return;
    current={version:m.version,sequence:m.sequence};
    for(const node of controls){
      const id=node.dataset.cmsId, value=m.fields[id], original=originals.get(node);
      if(value===original.text){if(node.textContent!==value || node.childNodes.length!==original.nodes.length)node.replaceChildren(...original.nodes.map(n=>n.cloneNode(true)));}
      else node.textContent=value;
      node.setAttribute('aria-label',specs.get(id).label+': '+(value||'Tom tekst'));
      node.setAttribute('aria-pressed',String(m.selected===id));
    }
    reply('mr-preview-rendered',current);
  });
  reply('mr-preview-ready',{source});
}
export function corporatePreviewScript(){
  return `(${mountCorporatePreview.toString()})(${JSON.stringify({editorOrigin:corporateEditorOrigin,previewOrigin:corporatePreviewOrigin,
    path:corporatePreviewPath,catalogue:corporatePreviewCatalogue,fields:corporatePreviewFields,sources:corporatePreviewSources})});\n`;
}
