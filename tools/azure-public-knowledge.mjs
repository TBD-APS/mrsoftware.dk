import { createHash } from 'node:crypto';
import { agentProductIds, origin, renderAzureHomepageMarkdown, publicCompanyFacts } from './azure-minimum-pages.mjs';
import { renderAzureProductMarkdown } from './azure-product-pages.mjs';
import { localeHome, publicLocales } from './azure-locales.mjs';
import { knowledgeLocales, knowledgeProductIds } from './azure-public-knowledge-query.mjs';
export { knowledgeLocales, retrievePublicKnowledge, publicKnowledgeQueryPolicy } from './azure-public-knowledge-query.mjs';

// Only the two reviewed catalogue languages. Other public pages remain available
// independently; an unmeasured locale is not a translated knowledge entry.
export const publicKnowledgeVersion = 'mrsoftware-public-knowledge.v1';
export const publicKnowledgePath = '/.well-known/mrsoftware-public-knowledge.json';
const unmeasuredLocales = publicLocales.filter(locale=>!knowledgeLocales.includes(locale));
const sha = text => createHash('sha256').update(text,'utf8').digest('hex');
const ordinal = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const controls = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const maxEntryBytes = 16*1024, maxEntries = 128;
export const maxPublicKnowledgeBytes = 512*1024;
const homeIds = ['company.about','company.products','company.workflow-transit','company.workflow-arrival','company.workflow-example','company.team','company.start','company.demo','company.pricing','company.contact'];
const productIds = id => [id+'.overview',id+'.what',...(id==='shippy'?[id+'.tracking']:[]),id+'.audience',id+'.features',id+'.start',id+'.pricing',id+'.related'];

// The current public Markdown renderer already escapes CMS text: a title or a
// multiline field cannot inject an extra heading. Bind semantic stable IDs to
// the deliberate section order, and fail closed if a renderer changes shape.
function sections(markdown, ids) {
  const body = markdown.split('\n---\n',1)[0].trimEnd();
  const matches = [...body.matchAll(/^#{1,2} ([^\r\n]+)$/gm)];
  if (matches.length !== ids.length || matches[0]?.index!==0) throw new Error('Public knowledge section contract changed');
  return matches.map((match,i)=>({id:ids[i],title:match[1],text:body.slice(match.index+match[0].length,matches[i+1]?.index??body.length).trim()}));
}
function entry(locale, sourceUrl, {id,title,text}) {
  if (!/^[a-z0-9][a-z0-9.-]{0,99}$/.test(id) || !knowledgeLocales.includes(locale) || !title.trim() || title.length>200 ||
      [id,locale,title,sourceUrl].some(s=>controls.test(s)) || !text || controls.test(text.replaceAll('\n','')) || Buffer.byteLength(text,'utf8')>maxEntryBytes)
    throw new Error('Invalid public knowledge entry');
  const url = new URL(sourceUrl);
  const home = localeHome(locale);
  if (url.href!==sourceUrl || url.origin!==origin || url.username || url.password || url.search || url.hash && !(url.pathname===home&&url.hash==='#holdet') ||
      ![home,...agentProductIds.map(id=>`${home}products/${id}/`)].includes(url.pathname)) throw new Error('Invalid public knowledge source');
  return {id,locale,title,sourceUrl,contentSha256:sha(text),text};
}
export function publicKnowledgeManifest(snapshot, options) {
  if(JSON.stringify(agentProductIds)!==JSON.stringify(knowledgeProductIds))throw new Error('Review public knowledge product catalogue');
  const entries = [];
  for(const locale of knowledgeLocales){
    const home = origin+localeHome(locale);
    for (const section of sections(renderAzureHomepageMarkdown(locale,snapshot,options),homeIds))
      entries.push(entry(locale,home+(section.id==='company.team'?'#holdet':''),section));
    // Exact company identifiers are also public machine-readable homepage facts.
    // Values are neutral identifiers, not a generated Danish/English translation.
    entries.push(entry(locale,home,{id:'company.legal',title:locale==='da'?'Virksomhedens stamdata':'Company details',text:publicCompanyFacts()}));
    for(const id of agentProductIds){
      const page = home+'products/'+id+'/';
      for(const section of sections(renderAzureProductMarkdown(locale,id,snapshot,options),productIds(id)))
        if(!section.id.endsWith('.related')) entries.push(entry(locale,page,section));
    }
  }
  entries.sort((a,b)=>ordinal(a.locale,b.locale)||ordinal(a.id,b.id));
  if(entries.length>maxEntries || new Set(entries.map(e=>`${e.locale}\t${e.id}`)).size!==entries.length)throw new Error('Invalid public knowledge inventory');
  const revision = revisionFor(entries);
  return validatePublicKnowledgeManifest({schemaVersion:publicKnowledgeVersion,revision,locales:[...knowledgeLocales],unmeasuredLocales,entries});
}

const revisionFor = entries => sha(entries.map(e=>[e.locale,e.id,e.title,e.sourceUrl,e.contentSha256].join('\t')).join('\n'));
const exactKeys = (value,keys) => value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
export function validatePublicKnowledgeManifest(value) {
  if(!exactKeys(value,['schemaVersion','revision','locales','unmeasuredLocales','entries'])||value.schemaVersion!==publicKnowledgeVersion||
      JSON.stringify(value.locales)!==JSON.stringify(knowledgeLocales)||JSON.stringify(value.unmeasuredLocales)!==JSON.stringify(unmeasuredLocales)||
      !Array.isArray(value.entries)||!value.entries.length||value.entries.length>maxEntries||
      Buffer.byteLength(JSON.stringify(value),'utf8')>maxPublicKnowledgeBytes)throw new Error('Invalid public knowledge manifest');
  const seen=new Set();let previous='';
  for(const item of value.entries){
    if(!exactKeys(item,['id','locale','title','sourceUrl','contentSha256','text'])||Object.values(item).some(v=>typeof v!=='string'))throw new Error('Invalid public knowledge entry shape');
    const checked=entry(item.locale,item.sourceUrl,item);
    if(checked.contentSha256!==item.contentSha256)throw new Error('Public knowledge entry hash mismatch');
    const key=item.locale+'\t'+item.id;
    if(previous&&ordinal(previous,key)>=0)throw new Error('Public knowledge order or duplicate');
    previous=key;seen.add(item.locale);
  }
  if(seen.size!==knowledgeLocales.length||revisionFor(value.entries)!==value.revision)throw new Error('Public knowledge revision mismatch');
  return value;
}
