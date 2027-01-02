import { theRoom } from './room-shops.mjs';
import { articleInput, articleOutput, articleRole, reviewedArticleShop } from './room-article-gateway.mjs';

// Source-only ticket protocol. Inject an atomic expiring server store and a renderer-service verifier;
// no production store/client, environment value, service ID, route or IAM authority is created here.
const cmsOrigin = theRoom.cmsOrigin, rendererOrigin = theRoom.page.origin;
const target = Object.freeze({site:'the-room',organizationId:theRoom.organization,applicationId:'shoppy',installationId:theRoom.installation,clientId:theRoom.client});
const binding = Object.freeze({site:target.site,installationId:target.installationId});
const digestPattern = /^[a-f0-9]{64}$/;
const digest = value => typeof value === 'string' && digestPattern.test(value);
const sameTarget = candidate => candidate && Object.keys(candidate).length === Object.keys(target).length && Object.keys(target).every(name=>candidate[name]===target[name]);
const hex = bytes => Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
const hash = async text => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
// Stable structural encoding; the same CMS body with reordered object properties is not a new revision.
const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value) : Array.isArray(value)
  ? '['+value.map(canonical).join(',')+']' : '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
const exact = (value,names) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length===names.length && names.every(name=>Object.hasOwn(value,name));
const proof = value => articleInput('room-articles-preview',value);
const sameProof = (one,two) => one?.id===two?.id && one?.editToken===two?.editToken && one?.version===two?.version;
export const articleLaunchOperations = Object.freeze(['room-articles-launch','room-articles-authorize']);
export function articleLaunchInput(operation,body) {
  if(operation==='room-articles-launch')return proof(body);
  if(operation!=='room-articles-authorize' || !exact(body,['binding','id','editToken','version','ticket','challenge']) || !digest(body.ticket) || !digest(body.challenge))return null;
  const {ticket,challenge,...revision}=body; const admitted=proof(revision);
  return admitted?{...admitted,ticket,challenge}:null;
}
export class ArticleTicketError extends Error { constructor(code,status){super(code);this.code=code;this.status=status;} }
const reject = (code='forbidden',status=403) => { throw new ArticleTicketError(code,status); };
const unavailable = () => reject('preview_unavailable',503);
const stale = () => reject('stale_version',409);

export function createRoomArticleTickets({store,verifyRenderer,clock=()=>Date.now(),ttlMs=30_000}={}) {
  if(!store || typeof store.create!=='function' || typeof store.read!=='function' || typeof store.compareAndSwap!=='function' || typeof verifyRenderer!=='function' || !Number.isInteger(ttlMs) || ttlMs<1000 || ttlMs>60_000) throw Error('Invalid private article ticket dependencies.');
  // The issuer only receives an already signature-verified and actively introspected CMS cookie from its existing broker.
  // The token itself is never persisted, returned, or forwarded to the renderer; exact digest pins the browser session.
  async function session(context) {
    const {shop,config,identity,token,scope}=context??{};
    if(!reviewedArticleShop(shop,config) || !articleRole(identity, target.organizationId) || scope?.read!==true ||
      typeof token!=='string' || token.length>16384 || !Number.isSafeInteger(identity.exp) || identity.exp*1000<=clock()) reject();
    return {actor:identity.sub,sessionSha256:await hash(token),sessionExpires:identity.exp*1000};
  }
  function readAnswer(answer,input) {
    if(!sameProof(answer,input) || !articleOutput('room-articles-preview',answer,input,{read:true})) reject('stale_version',409);
    // Reference authorization belongs to a separately reviewed resolver. Until it exists, the issuer may not create a frame for those drafts.
    const bundled=new Set(['mint-front','mint-cup','off-white-front','off-white-cup','off-white-lid','blender-pair','strawberry-banana','banana-cocoa','berries-skyr','frozen-berries','clean-blender']);
    if((answer.draft.heroAssetId && !bundled.has(answer.draft.heroAssetId)) || answer.draft.relatedProductIds?.length || answer.draft.relatedContentIds?.length ||
      !Array.isArray(answer.draft.body) || answer.draft.body.some(block=>block?.type==='model' && block.assetId || block?.type==='image' && block.assetId && !bundled.has(block.assetId))) reject('preview_unavailable',422);
    return answer.draft;
  }
  async function issue(context,input,answer) {
    const admitted=proof(input); if(!admitted)reject('invalid_request',400);
    const current=await session(context), body=readAnswer(answer,admitted), ticket=random(), key=await hash(ticket), expiresAt=Math.min(clock()+ttlMs,current.sessionExpires);
    if(expiresAt<=clock())reject();
    const entry={state:'issued',target,rendererOrigin,cmsOrigin,actor:current.actor,sessionSha256:current.sessionSha256,
      expiresAt,revision:{id:admitted.id,editToken:admitted.editToken,version:admitted.version},bodySha256:await hash(canonical(body))};
    if(!await store.create(key,entry))unavailable();
    return {binding,...entry.revision,url:rendererOrigin+'/_private/cms-article-preview/'+ticket};
  }
  async function redeem(ticket,attestation) {
    if(!digest(ticket))reject('invalid_request',400);
    // Trust only the injected verifier's authenticated service principal, not the public request host, headers or query.
    const peer=await verifyRenderer(attestation);
    if(!peer || peer.rendererOrigin!==rendererOrigin || peer.cmsOrigin!==cmsOrigin || !sameTarget(peer.target))reject();
    const key=await hash(ticket), entry=await store.read(key);
    if(!entry || entry.state!=='issued' || entry.expiresAt<=clock())stale();
    if(!sameTarget(entry.target) || entry.rendererOrigin!==rendererOrigin || entry.cmsOrigin!==cmsOrigin || !proof({binding,...entry.revision}) || !digest(entry.bodySha256) || !digest(entry.sessionSha256))reject();
    const challenge=random(), consumed={...entry,state:'redeemed',challengeSha256:await hash(challenge)};
    if(entry.expiresAt<=clock() || !await store.compareAndSwap(key,entry,consumed) || entry.expiresAt<=clock())stale();
    // Only the pinned revision + challenge are embedded in the inert frame shell, never a body or actor/credential.
    return {binding,selection:entry.revision,launch:{ticket,challenge},rendererOrigin,cmsOrigin,expiresAt:entry.expiresAt};
  }
  async function authorize(context,input,answer) {
    const admitted=articleLaunchInput('room-articles-authorize',input); if(!admitted)reject('invalid_request',400);
    const current=await session(context), body=readAnswer(answer,admitted), key=await hash(admitted.ticket), entry=await store.read(key);
    if(!entry || entry.state!=='redeemed' || entry.expiresAt<=clock() || !sameProof(entry.revision,admitted))stale();
    if(!sameTarget(entry.target) || entry.rendererOrigin!==rendererOrigin || entry.cmsOrigin!==cmsOrigin || entry.actor!==current.actor ||
      entry.sessionSha256!==current.sessionSha256 || entry.challengeSha256!==await hash(admitted.challenge))reject();
    if(entry.bodySha256!==await hash(canonical(body)))stale();
    if(entry.expiresAt<=clock() || current.sessionExpires<=clock() || !await store.compareAndSwap(key,entry,{...entry,state:'authorized'}) || entry.expiresAt<=clock() || current.sessionExpires<=clock())stale();
    return {binding,...entry.revision,ticket:admitted.ticket,challenge:admitted.challenge,draft:body};
  }
  return Object.freeze({issue,redeem,authorize});
}
