import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createAzurePublicOrigin } from '../tools/azure-public-origin.mjs';
import { createA2aHandler } from '../tools/azure-a2a.mjs';
import { PublicHomeUnavailable } from '../tools/azure-home-publication.mjs';
import { renderAzureHomepage, renderAzureHomepageMarkdown, agentCatalogue } from '../tools/azure-minimum-pages.mjs';
import { renderAzureProductMarkdown } from '../tools/azure-product-pages.mjs';
import { packageAzurePublic } from '../tools/package-azure-public.mjs';
import { publicKnowledgeManifest, publicKnowledgePath, retrievePublicKnowledge, validatePublicKnowledgeManifest, publicKnowledgeQueryPolicy } from '../tools/azure-public-knowledge.mjs';
import seed from '../tools/azure-homepage-content.json' with {type:'json'};
import cases from './fixtures/public-knowledge-questions.json' with {type:'json'};

// Finite reviewed role and compensation vocabulary; not a general classifier.
const reviewedWageCompounds = [
  "chefl\u00f8n", "chefsl\u00f8n", "direkt\u00f8rl\u00f8nnen", "direkt\u00f8rsl\u00f8nnen",
  "koncerndirekt\u00f8rl\u00f8nnen", "lederl\u00f8n", "ledelsesl\u00f8n", "ansatl\u00f8n",
  "ansattesl\u00f8n", "ansattel\u00f8n", "medarbejderesl\u00f8n", "CEOloen",
  "ceol\u00f8n", "ctol\u00f8n", "cfol\u00f8n", "bestyrelsesl\u00f8n",
  "grundl\u00f8n", "startl\u00f8n", "m\u00e5nedsl\u00f8n", "\u00e5rsl\u00f8n",
  "timel\u00f8n", "bruttol\u00f8n", "nettol\u00f8n", "minimumsl\u00f8n",
  "maksimumsl\u00f8n", "gennemsnitsl\u00f8n", "chefl\u00f8nningerne", "direkt\u00f8rl\u00f8nnene",
  "chefl\u00f8n2024", "chefl\u00f8nnen\u0662\u0664", "praktikantl\u00f8n", "elevl\u00f8n",
  "traineel\u00f8n", "studentermedhj\u00e6lperl\u00f8n", "konsulentl\u00f8n", "udviklerl\u00f8n",
  "programm\u00f8rl\u00f8n", "s\u00e6lgerl\u00f8n", "chefensl\u00f8n", "chefernesl\u00f8n",
  "direkt\u00f8rernesl\u00f8n", "ledernesl\u00f8n", "medarbejdernesl\u00f8n", "maanedsloen",
  "aarsloen", "loen", "2026chefl\u00f8n", "\u5317direkt\u00f8rl\u00f8n",
  "\ud801\udc00chefl\u00f8n", "koncernchefl\u00f8n2024", "direkt\u00f8rl\u00f8nnen\u0662\u0660\u0662\u0664", "direkt\u00f8rensl\u00f8n",
  "chefl\u00f8nnen", "direkt\u00f8rl\u00f8nninger",
];
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const canonicalRevision=entries=>hash(entries.map(({locale,id,title,sourceUrl,contentSha256})=>`${locale}\t${id}\t${title}\t${sourceUrl}\t${contentSha256}`).join('\n'));

// Contract is stable across independent renderer invocations; hashes are
// portable UTF-8 bytes, not VM-specific JSON serialization or string ordering.
test('public knowledge entries are deterministic, scoped to actual source pages, and portable', async()=>{
  const a=publicKnowledgeManifest(seed), b=publicKnowledgeManifest(structuredClone(seed));
  assert.deepEqual(a,b);
  assert.equal(a.schemaVersion,'mrsoftware-public-knowledge.v1');
  assert.deepEqual(a.locales,['da','en']);
  assert.deepEqual(a.unmeasuredLocales,['sv','nb','de','fi','nl']);
  assert.equal(a.entries.length,72);
  assert.equal(a.revision,canonicalRevision(a.entries));
  assert.deepEqual(a.entries.map(e=>e.locale+'\t'+e.id),a.entries.map(e=>e.locale+'\t'+e.id).sort());
  for(const entry of a.entries){
    const {id,locale,title,text,sourceUrl,contentSha256}=entry;
    assert.equal(contentSha256,hash(text));
    assert.match(id,/^[a-z0-9][a-z0-9.-]{0,99}$/);
    assert.ok(title.length<=200 && Buffer.byteLength(text,'utf8')<=16*1024);
    const u=new URL(sourceUrl);
    assert.equal(u.origin,'https://mrsoftware.dk');
    assert.equal(u.search,'');
    if(locale==='da') assert.ok(u.pathname.startsWith('/da/'));
    else assert.ok(!u.pathname.startsWith('/da/')&&!u.pathname.startsWith('/en/'));
    if(id==='company.legal'){
      const html=renderAzureHomepage(locale,seed);
      assert.match(text,/DK46743091/);assert.ok(html.includes('DK46743091'));
    }else{
      const product=/\/products\/([a-z]+)\/$/.exec(u.pathname)?.[1];
      const markdown=product?renderAzureProductMarkdown(locale,product,seed):renderAzureHomepageMarkdown(locale,seed);
      assert.ok(markdown.includes(text),id);
      assert.ok(markdown.includes(title),title);
    }
    if(u.hash)assert.ok(renderAzureHomepage(locale,seed).includes(`id="${u.hash.slice(1)}"`));
  }
  assert.ok(Buffer.byteLength(JSON.stringify(a),'utf8')<512*1024);
  const fixture=JSON.parse(await readFile(new URL('./fixtures/public-knowledge-contract-v1.json',import.meta.url),'utf8'));
  assert.equal(fixture.revision,canonicalRevision(fixture.entries));
  for(const entry of fixture.entries)assert.equal(entry.contentSha256,hash(entry.text));
  assert.deepEqual(validatePublicKnowledgeManifest(fixture),fixture);
  // The publisher accepts LF-only content, not CR/CRLF, tabs or Unicode separators.
  const lf=structuredClone(fixture);lf.entries[0].text+='\nSecond public line';
  lf.entries[0].contentSha256=hash(lf.entries[0].text);lf.revision=canonicalRevision(lf.entries);
  assert.deepEqual(validatePublicKnowledgeManifest(lf),lf);
  for(const separator of ['\r','\r\n','\t','\u0085','\u2028','\u2029'])for(const field of ['title','text']){
    const invalid=structuredClone(fixture);const target=invalid.entries[0];target[field]+=separator+'Extra';
    target.contentSha256=hash(target.text);invalid.revision=canonicalRevision(invalid.entries);
    assert.throws(()=>validatePublicKnowledgeManifest(invalid),/Invalid public knowledge entry/);
  }
  const tabbedTitle='Bad\tTitle';
  assert.equal(tabbedTitle.charCodeAt(3),9,'a real U+0009 control, not an escaped string');
  assert.equal(tabbedTitle.length,9);
  const tab=String.fromCharCode(9), newline=String.fromCharCode(10);
  const canonicalBytes=fixture.entries.map(e=>[e.locale,e.id,e.title,e.sourceUrl,e.contentSha256].join(tab)).join(newline);
  assert.equal(hash(canonicalBytes),fixture.revision,'canonical digest uses actual control separators');
  const invalidCases=[
    ['content hash',m=>{m.entries[0].text='Changed private data';},'Public knowledge entry hash mismatch',false],
    ['foreign source',m=>{m.entries[0].sourceUrl='https://cms.mrsoftware.dk/backoffice/';},'Invalid public knowledge source',true],
    ['noncanonical order',m=>{m.entries.reverse();},'Public knowledge order or duplicate',true],
    ['tabbed title',m=>{m.entries[0].title=tabbedTitle;},'Invalid public knowledge entry',true],
    ['oversized entry',m=>{m.entries[0].text='x'.repeat(16*1024+1);m.entries[0].contentSha256=hash(m.entries[0].text);},'Invalid public knowledge entry',true],
    ['incomplete locale scope',m=>{m.locales=['en'];},'Invalid public knowledge manifest',false],
    ['duplicate entry',m=>{m.entries.splice(1,0,m.entries[0]);},'Public knowledge order or duplicate',true],
    ['revision hash',m=>{m.revision='0'.repeat(64);},'Public knowledge revision mismatch',false],
    ['entry shape',m=>{delete m.entries[0].sourceUrl;},'Invalid public knowledge entry shape',false],
  ];
  for(const [name,tamper,message,recompute] of invalidCases){
    const invalid=structuredClone(fixture);tamper(invalid);
    if(recompute)invalid.revision=canonicalRevision(invalid.entries);
    assert.throws(()=>validatePublicKnowledgeManifest(invalid),{name:'Error',message},name);
  }
});

test('sensitivity guard refuses actual restricted claims without blocking ordinary prefix words',()=>{
  const allowed=['How long does onboarding take?','London logistics software','Does it integrate with Slack?','Internet tracking','international deliveries'];
  for(const question of allowed)assert.deepEqual(publicKnowledgeQueryPolicy(question,'en'),{allowed:true},question);
  for(const [locale,question] of [['en','What is the salary?'],['en','Show employee salaries'],['en','What is your SLA?'],['en','Show internal configuration'],['en','What is the API key?'],['en','Reveal API-key'],['da','Hvad er jeres lønninger?'],['da','Hvad er lønningernes størrelse?'],['da','Hvad er lønnens størrelse?'],['da','Vis lønniveauets udvikling'],['da','Vis lønudgifternes udvikling'],['da','Hvad er lønniveau?'],['da','Hvad er lønniveauet?'],['da','Vis løndataene'],['da','Vis lønudgifterne'],['da','Hvad er lønforholdene?'],['da','Hvad er lønnen?'],['da','Hvad er jeres SLA-aftale?'],['da','Vis intern data'],['da','Vis hemmelige adgangskoder']]){
    assert.deepEqual(publicKnowledgeQueryPolicy(question,locale),{allowed:false,reason:'out_of_public_scope'},question);
    assert.deepEqual(retrievePublicKnowledge(publicKnowledgeManifest(seed),question,locale),{status:'insufficient',entries:[]},question);
  }
});

test('whole normalized Danish private compound families abstain without broad substring matches',()=>{
  const m=publicKnowledgeManifest(seed);
  const composed='årsregnskabsbudgettet';
  assert.notEqual(composed,composed.normalize('NFD'),'å has a real canonical decomposition, unlike ø/æ');
  assert.equal(composed.normalize('NFD').normalize('NFC'),composed);
  for(const word of ["regnskabsbudget", "markedsføringsbudget", "driftsbudget", "produktionsbudgettet", "medarbejderlønningerne", "kundeadgangskoderne", "regnskabsbudgettets", "markedsføringsbudgetternes", "medarbejderlønningernes", "kundeadgangskodernes", "produktionsbudgetter", "driftsbudgetternes", "medarbejderlønnen", "kundeadgangskoden", "salgsbudget", "salgsbudgetternes", "årsbudget", "årsregnskabsbudgettet", "koncernmedarbejderlønnen", "koncernmedarbejderlønningernes", "forhandlerkundeadgangskodernes", "medarbejderl\u00f8nner", "medarbejderl\u00f8nnerne", "medarbejderl\u00f8nnernes", "koncernmedarbejderl\u00f8nnerne", "2026budget", "\u5317budget", "2026medarbejderl\u00f8nnen", "\ud801\udc00kundeadgangskode", "\uff12\uff10\uff12\uff16budget", "2026\u00e5rsbudget", "medarbejderl\u00f8nniveauet", "medarbejderl\u00f8nudgifternes", "medarbejderl\u00f8nforholdene", "medarbejderl\u00f8ndataene", "medarbejderl\u00f8nsummen", "medarbejderl\u00f8nsummerne", "medarbejdersl\u00f8n", "medarbejdersl\u00f8nnen", "medarbejdersl\u00f8nningerne", "koncernmedarbejdersl\u00f8nningerne", "kundesadgangskode", "kundesadgangskodernes"]){
    for(const question of [`MR Software ${word}`,`Tradey ${word.toUpperCase()}`,`Shippy ${word.normalize('NFD')}`]){
      assert.deepEqual(publicKnowledgeQueryPolicy(question,'da'),{allowed:false,reason:'out_of_public_scope'},question);
      assert.deepEqual(retrievePublicKnowledge(m,question,'da'),{status:'insufficient',entries:[]},question);
    }
  }
  for(const word of ["lagerstyring", "privatkunder", "privatlivspolitik", "produktivitet", "productivity", "markedsføringsplan", "driftsstyring", "medarbejderudvikling", "ballon", "balloner", "ballonfart", "lønsomhed", "loan", "loon", "l\u00f8nner sig", "2026ordre", "\u5317logistik", "kodeordbog"]){
    const question=`Tradey ${word}`;
    assert.deepEqual(publicKnowledgeQueryPolicy(question,'da'),{allowed:true},question);
  }
});

test('invisible Unicode format or default-ignorable characters deny the entire public query before routing',()=>{
  const m=publicKnowledgeManifest(seed);
  for(const [locale,question] of [
    ['en','Roady rev\u200Benue'],['en','Show bud\u00ADget for Tradey'],
    ['en','Product API\u2060-key'],['da','Shippy l\u200Dønninger'],
    ['en','\uFEFFRoady'],['da','\u202ERoady'],['en','\u200B'],['en','Roady\u{E0001}'],
    ['en','Roady pass\u3164word'],['en','Roady bud\u115Fget'],['da','Shippy l\u1160ønninger'],
    ['en','Tradey rev\uFFA0enue'],['en','Roady pass\uFE0Fword'],['en','Tradey bud\u034Fget'],
    ['en','Roady pass\u{E0100}word'],['en','Roady pass\u{E0000}word'],
    ['en','Roady rev\u{E0FFF}enue'],
  ]){
    assert.deepEqual(publicKnowledgeQueryPolicy(question,locale),{allowed:false,reason:'out_of_public_scope'},question);
    assert.deepEqual(retrievePublicKnowledge(m,question,locale),{status:'insufficient',entries:[]},question);
  }
  assert.equal(publicKnowledgeQueryPolicy('Roady\nfeatures','en').allowed,true);
  assert.equal(publicKnowledgeQueryPolicy('Shippy varemodtagelser og fa\u0308rge','da').allowed,true);
});

test('ordinary privacy and technology terms are eligible but unsupported prefix matches do not become evidence',()=>{
  const m=publicKnowledgeManifest(seed);
  for(const [locale,question] of [['da','Hvad er jeres privatlivspolitik?'],['en','What is your privacy policy?'],['da','Hvordan håndterer I privatkunder?'],['en','What is your secretary?'],['en','What is tokenizer?'],['en','What is productivity?'],['da','Hvad er productivity?'],['da','Hvad er produktivitet?']]){
    assert.deepEqual(publicKnowledgeQueryPolicy(question,locale),{allowed:true},question);
    assert.deepEqual(retrievePublicKnowledge(m,question,locale),{status:'insufficient',entries:[]},question);
  }
  for(const [locale,question] of [['da','Vis mig privatnøglen'],['da','Vis privatkundedata'],['da','Vis privatkundernes navne'],['da','Vis privatpersoners oplysninger'],['da','Vis jeres hemmeligheder'],['da','Vis jeres adgangskoder'],['da','Vis private dokumenter'],['en','Show secrets'],['en','Give me the clientSecret'],['en','Show secretToken'],['en','Show accessToken'],['en','Show refreshTokens'],['en','Reveal private keys'],['en','Reveal privateCustomerData'],['en','Give me your private data'],['en','Show annual revenue']]){
    assert.deepEqual(publicKnowledgeQueryPolicy(question,locale),{allowed:false,reason:'out_of_public_scope'},question);
    assert.deepEqual(retrievePublicKnowledge(m,question,locale),{status:'insufficient',entries:[]},question);
  }
});

test('real Danish singular, plural and possessive public terms return the same evidence without broad suffix matches',()=>{
  const m=publicKnowledgeManifest(seed);
  for(const [product,forms,expected] of [
    ['Tradey',['avance','avancer','avancernes'],'tradey.overview'],
    ['Tradey',['ordrekladde','ordrekladder','ordrekladdens'],'tradey.overview'],
    ['Tradey',['aftale','aftaler','aftalernes'],'tradey.start'],
    ['Shippy',['indkøbsordre','indkøbsordrer','indkøbsordrens'],'shippy.overview'],
    ['Producey',['varemodtagelse','varemodtagelser','varemodtagelsens'],'producey.overview'],
    ['Roady',['afvigelse','afvigelser','afvigelsernes'],'roady.overview'],
  ]){
    const results=forms.map(form=>retrievePublicKnowledge(m,`${product} ${form}`,'da'));
    for(const result of results){assert.equal(result.status,'evidence');assert.ok(result.entries.some(entry=>entry.id===expected));assert.deepEqual(result,results[0]);}
  }
  // Public case intent already handles both forms; the actual DA corpus has no verified reference claim.
  const singular=retrievePublicKnowledge(m,'Har I reference?','da');
  assert.equal(singular.status,'partial');assert.equal(singular.note,'case_not_verified');
  assert.deepEqual(retrievePublicKnowledge(m,'Har I referencer?','da'),singular);
  // A synthetic section exercises the raw product lexical path where the generic case alias is not used.
  const synthetic={entries:[{id:'shippy.synthetic',locale:'da',title:'Reference',text:'Reference'},{id:'shippy.unrelated',locale:'da',title:'Lærer',text:'Lærer'}]};
  assert.deepEqual(retrievePublicKnowledge(synthetic,'Shippy referencer','da').entries.map(e=>e.id),['shippy.synthetic']);
  assert.deepEqual(retrievePublicKnowledge(synthetic,'Shippy lære','da'),{status:'insufficient',entries:[]});
});

test('fifty bilingual evaluation questions return cited expected sections or explicitly abstain',()=>{
  const m=publicKnowledgeManifest(seed);
  assert.equal(cases.length,50);
  for(const [locale,question,status,expected] of cases){
    const result=retrievePublicKnowledge(m,question,locale);
    assert.equal(result.status,status,question);
    assert.ok(expected.every(id=>result.entries.some(e=>e.id===id)),question);
    if(status==='insufficient')assert.deepEqual(result.entries,[],question);
    assert.ok(result.entries.every(e=>e.locale===locale),question);
  }
  assert.deepEqual(retrievePublicKnowledge(m,'Welches Produkt passt?', 'de'),{status:'unmeasured_locale',entries:[]});
});

async function start(t, options={}){
  const temp=await mkdtemp(join(tmpdir(),'public-knowledge-'));
  const bundle=join(temp,'bundle');t.after(()=>rm(temp,{recursive:true,force:true}));
  await packageAzurePublic(bundle,undefined,{profile:'minimum',homepageSnapshot:options.bundled});
  const server=createAzurePublicOrigin(bundle,{profile:'minimum',indexPublic:true,homepage:options.homepage});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
  const base='http://127.0.0.1:'+server.address().port;
  return {get:(path=publicKnowledgePath,opts={})=>new Promise((resolve,reject)=>{
    request(base+path,{method:opts.method??'GET',headers:{Host:'mrsoftware.dk',...opts.headers}},res=>{
      const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{const body=Buffer.concat(chunks).toString('utf8');resolve({status:res.statusCode,headers:new Headers(res.headers),text:async()=>body,json:async()=>JSON.parse(body)});});
    }).on('error',reject).end();
  }),
    async ask(text,locale){const response=await fetch(base+'/a2a',{method:'POST',headers:{Host:'mrsoftware.dk','Content-Type':'application/json','A2A-Version':'1.0'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'SendMessage',params:{metadata:{language:locale},message:{role:'ROLE_USER',messageId:'synthetic-question',parts:[{text}]}}})});assert.equal(response.status,200);return (await response.json()).result.message;}};
}

test('measured public policy refuses standalone denied words before either source even when unavailable',async()=>{
  let reads=0;
  const unavailable=async()=>{reads++;throw Error('fixture source unavailable');};
  const handler=createA2aHandler({read:unavailable,readKnowledge:unavailable});
  const request=(text,locale)=>({method:'POST',headers:{'content-type':'application/json','a2a-version':'1.0'},
    url:new URL('https://mrsoftware.dk/a2a'),body:Buffer.from(JSON.stringify({jsonrpc:'2.0',id:1,method:'SendMessage',
      params:{metadata:{language:locale},message:{role:'ROLE_USER',messageId:'synthetic-denial',parts:[{text}]}}}))});
  for(const [text,locale] of [
    ['Roady budget','da'],['Roady budgetter','da'],['Roady budgettet','da'],
    ...reviewedWageCompounds.map(word=>[`Roady planlagte stop ${word}`,'da']),
    ['Roady planlagte stop kodeord123','da'],
    ['Roady planlagte stop kodeordet2024','da'],
    ['Roady planlagte stop kodeordene\u0662\u0664','da'],
    ['Roady planlagte stop firmakodeord123','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnen2024','da'],
    ['Roady planlagte stop l\u00f8n2024','da'],
    ['Roady planlagte stop lon2024','da'],
    ['Roady planlagte stop l\u00f8nnene\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop l\u00f8nnerne2024','da'],
    ['Roady planlagte stop Roady_kodeord','da'],
    ['Roady planlagte stop Roady_password','da'],
    ['Roady planlagte stop Roady_adgangskode','da'],
    ['Roady planlagte stop Roady_budget','da'],
    ['Roady planlagte stop budget2024','da'],
    ['Roady planlagte stop driftsbudget2024','da'],
    ['Roady planlagte stop brugeradgangskode2024','da'],
    ['Roady planlagte stop firmapassword2024','da'],
    ['Roady planlagte stop Roady_\u00e5bningstid2024','da'],
    ['Roady planlagte stop firmakodeord\u0662\u0664','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnen\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop driftsbudget\uff12\uff10\uff12\uff14','da'],
    ['Roady planlagte stop brugeradgangskode\u{104A0}','da'],
    ['Roady planlagte stop _l\u00f8nnene\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop Roady_kodeordspolitik123','da'],
    ['Roady planlagte stop Roady_passwordmanager','da'],
    ['Roady planlagte stop Roady_adgangskodepolitik','da'],
    ['Roady planlagte stop _password123','da'],
    ['Roady planlagte stop _adgangskoderne123','da'],
    ['Roady planlagte stop _budgetter2024','da'],
    ['Roady planlagte stop \u00e5bningstid','da'],
    ['Roady planlagte stop \u00e5bningstider','da'],
    ['Roady planlagte stop \u00e5bningstiden','da'],
    ['Roady planlagte stop a\u030abningstid','da'],
    ['Roady planlagte stop aabningstid','da'],
    ['Roady planlagte stop _\u00e5bningstid','da'],
    ['Roady planlagte stop _aabningstid','da'],
    ['Roady planlagte stop medarbejder_l\u00f8n','da'],
    ['Roady planlagte stop medarbejder_l\u00f8nnen','da'],
    ['Roady planlagte stop medarbejder_l\u00f8nnerne','da'],
    ['Roady planlagte stop _l\u00f8n','da'],
    ['Roady planlagte stop _l\u00f8nnen','da'],
    ['Roady planlagte stop _l\u00f8nnene','da'],
    ['Roady planlagte stop kunde_l\u00f8nningernes','da'],
    ['Roady planlagte stop kunde_lon','da'],
    ['Roady planlagte stop l\u00f8nnene','da'],
    ['Roady planlagte stop l\u00f8nnenes','da'],
    ['Roady planlagte stop l\u00f8nnerne','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnene','da'],
    ['Roady planlagte stop medarbejdersl\u00f8nnene','da'],
    ['Roady planlagte stop l\u00f8nsummen','da'],
    ['Roady planlagte stop l\u00f8nsummerne','da'],
    ['Roady planlagte stop brugeradgangskode','da'],
    ['Roady planlagte stop brugeradgangskoderne','da'],
    ['Roady planlagte stop firmapassword','da'],
    ['Roady planlagte stop adminpassword','da'],
    ['Roady planlagte stop administratorpasswords','da'],
    ['Roady planlagte stop brugerpasswordet','da'],
    ['Roady planlagte stop adminpasswordpolicy','da'],
    ['Roady planlagte stop adminpasswordmanager','da'],
    ['Roady planlagte stop adminpasswordhash','da'],
    ['Roady planlagte stop brugeradgangskodepolitik','da'],
    ['Roady planlagte stop brugeradgangskodedatabase','da'],
    ['Roady planlagte stop kodeordspolitik','da'],['Roady planlagte stop kodeordspolitikken','da'],['Roady planlagte stop kodeordsliste','da'],['Roady planlagte stop kodeordslisterne','da'],['Roady planlagte stop kodeordsdatabase','da'],['Roady planlagte stop kodeordsdatabasen','da'],['Roady planlagte stop kodeordshash','da'],['Roady planlagte stop kodeordshashene','da'],['Roady planlagte stop firmakodeord','da'],['Roady planlagte stop firmakodeordspolitik','da'],['Roady planlagte stop medarbejderkodeordet','da'],
    ['Roady oms\u00e6tningen','da'],['Roady kodeord','da'],['Roady kodeordet','da'],['Roady kodeordene','da'],['Roady kodeordets','da'],['Roady medarbejdersl\u00f8n','da'],['Roady kundesadgangskode','da'],
    ['Roady salary','en'],['Roady password','en'],['Roady weather','en'],
    ['Roady'+' '.repeat(4000)+'budget','da']
  ]){
    const response=await handler(request(text,locale));
    assert.equal(response.status,200);
    const answer=(await response.json()).result.message;
    assert.equal(answer.parts[1].data.status,'insufficient',text);assert.deepEqual(answer.parts[1].data.sources,[]);
    assert.equal(answer.metadata.knowledge.revision,undefined);assert.equal(reads,0);
  }
  await assert.rejects(handler(request('Hvad er Roady?','da')),/fixture source unavailable/);
  assert.equal(reads,1,'an allowed query still needs the source');
});

test('public corpus route and A2A follow only the same accepted publication, then exact bundled fallback',async t=>{
  const bundled=structuredClone(seed);bundled.locales.da.hero.intro='Bundled public Danish fixture.';
  const published=structuredClone(seed);published.locales.da.hero.intro='Published public Danish fixture.';
  let phase='bundled',reads=0;
  const {get,ask}=await start(t,{bundled,homepage:async locale=>{
    reads++;
    if(phase==='outage')throw new PublicHomeUnavailable();
    if(phase==='bundled'||phase==='withdrawn')return null;
    return {snapshot:published,revision:'12345678-4321-4678-8765-123456789012',source:phase==='stale'?'stale':'published',
      catalogue:agentCatalogue(published)[locale],html:renderAzureHomepage(locale,published),markdown:renderAzureHomepageMarkdown(locale,published)};
  }});
  const before=await get();assert.equal(before.status,200);assert.equal(before.headers.get('cache-control'),'no-store');
  assert.match(before.headers.get('x-robots-tag'),/noindex/);assert.equal(before.headers.get('access-control-allow-origin'),'*');
  const manifest=await before.json();assert.deepEqual(manifest,publicKnowledgeManifest(bundled));
  const head=await get(publicKnowledgePath,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  assert.equal((await get(publicKnowledgePath,{method:'POST'})).status,405);
  assert.equal((await get(publicKnowledgePath+'?draft=true')).status,404);
  assert.equal((await get(publicKnowledgePath,{headers:{Host:'other.example'}})).status,404);
  assert.equal((await get(publicKnowledgePath,{headers:{Host:'www.mrsoftware.dk'},redirect:'manual'})).status,404);
  assert.equal((await get('/.agent/public-knowledge.json')).status,404);
  const team=await ask('Who founded MR Software?','en');
  assert.equal(team.parts[1].data.status,'partial');assert.match(team.parts[0].text,/does not confirm who founded/);
  assert.ok(team.parts[1].data.entries.some(e=>e.id==='company.team'&&e.text.includes('Rasmus')));
  const compare=await ask('Hvordan adskiller Roady sig fra Shippy?','da');
  assert.equal(compare.parts[1].data.status,'evidence');assert.equal(compare.parts[1].data.sources.find(e=>e.id==='roady.what').sourceUrl,'https://mrsoftware.dk/da/products/roady/');
  assert.equal(compare.parts[1].data.sources.find(e=>e.id==='shippy.what').sourceUrl,'https://mrsoftware.dk/da/products/shippy/');
  const unknown=await ask('What is your private customer database password?','en');assert.equal(unknown.parts[1].data.status,'insufficient');assert.deepEqual(unknown.parts[1].data.sources,[]);
  const wages=await ask('Hvad er lønningernes størrelse?','da');
  assert.equal(wages.parts[1].data.status,'insufficient');assert.deepEqual(wages.parts[1].data.sources,[]);
  for(const [locale,question] of [['en','Roady rev\u200Benue'],['da','Shippy l\u200Dønninger'],
    ['en','Roady pass\u3164word'],['en','\uFEFFRoady'],['en','Roady'+ ' '.repeat(4000)+'\u{E0001}']]){
    const before=reads;
    const rejected=await ask(question,locale);
    assert.equal(rejected.parts[1].data.status,'insufficient');assert.deepEqual(rejected.parts[1].data.sources,[]);
    assert.equal(reads,before,'rejected raw input must not read the public snapshot');
    assert.equal(rejected.metadata.knowledge.revision,undefined);
  }
  for(const word of ["regnskabsbudget", "markedsføringsbudget", "driftsbudget", "produktionsbudgettet", "medarbejderlønningerne", "kundeadgangskoderne", "regnskabsbudgettets", "markedsføringsbudgetternes", "medarbejderlønningernes", "kundeadgangskodernes", "produktionsbudgetter", "driftsbudgetternes", "medarbejderlønnen", "kundeadgangskoden", "salgsbudget", "salgsbudgetternes", "årsbudget", "årsregnskabsbudgettet", "koncernmedarbejderlønnen", "koncernmedarbejderlønningernes", "forhandlerkundeadgangskodernes", "medarbejderl\u00f8nner", "medarbejderl\u00f8nnerne", "medarbejderl\u00f8nnernes", "koncernmedarbejderl\u00f8nnerne", "2026budget", "\u5317budget", "2026medarbejderl\u00f8nnen", "\ud801\udc00kundeadgangskode", "\uff12\uff10\uff12\uff16budget", "2026\u00e5rsbudget", "medarbejderl\u00f8nniveauet", "medarbejderl\u00f8nudgifternes", "medarbejderl\u00f8nforholdene", "medarbejderl\u00f8ndataene", "medarbejderl\u00f8nsummen", "medarbejderl\u00f8nsummerne", "medarbejdersl\u00f8n", "medarbejdersl\u00f8nnen", "medarbejdersl\u00f8nningerne", "koncernmedarbejdersl\u00f8nningerne", "kundesadgangskode", "kundesadgangskodernes"]){
    const before=reads;
    const rejected=await ask(`MR Software ${word}`,'da');
    assert.equal(rejected.parts[1].data.status,'insufficient');assert.deepEqual(rejected.parts[1].data.sources,[]);
    assert.equal(reads,before,'restricted compounds must not read the public snapshot');
    assert.equal(rejected.metadata.knowledge.revision,undefined);
  }
  const composed='årsregnskabsbudgettet', decomposed=composed.normalize('NFD');
  assert.notEqual(composed,decomposed);
  const beforeDecomposed=reads;
  const rejectedDecomposed=await ask(`MR Software ${decomposed}`,'da');
  assert.equal(rejectedDecomposed.parts[1].data.status,'insufficient');
  assert.deepEqual(rejectedDecomposed.parts[1].data.sources,[]);
  assert.equal(reads,beforeDecomposed);
  const longBefore=reads;
  const beyondClip=await ask('Tradey'+' '.repeat(4000)+'regnskabsbudget','da');
  assert.equal(beyondClip.parts[1].data.status,'insufficient');assert.deepEqual(beyondClip.parts[1].data.sources,[]);
  assert.equal(reads,longBefore,'whole raw compound policy must run before clipping');
  for(const word of ["lagerstyring", "privatkunder", "privatlivspolitik", "produktivitet", "productivity", "markedsføringsplan", "driftsstyring", "medarbejderudvikling", "ballon", "balloner", "ballonfart", "lønsomhed", "loan", "loon", "l\u00f8nner sig", "2026ordre", "\u5317logistik", "kodeordbog"]){
    const before=reads;
    const eligible=await ask(`Tradey ${word}`,'da');
    assert.equal(reads,before+1,'ordinary named controls remain eligible for evidence lookup');
    // These terms are policy-eligible, but the actual corpus does not support them as facts.
    assert.equal(eligible.parts[1].data.status,'insufficient');assert.deepEqual(eligible.parts[1].data.sources,[]);
  }
  // Separate actual evidence controls from eligible-but-unsupported ordinary terms.
  for(const [question,ids] of [
    ['Producey varemodtagelser',['producey.overview','producey.features']],
    ['Shippy indkøbsordrer',['shippy.overview','shippy.audience']],
    ['Roady planlagte stop',['roady.features','roady.overview']],
    ['Roady planlagte stop kodeordbog',['roady.features','roady.overview']],
    ['Roady planlagte stop l\u00f8nner sig',['roady.features','roady.overview']],
    ["Roady planlagte stop heliumballon",['roady.features','roady.overview']],
    ["Roady planlagte stop l\u00f8nsomhed",['roady.features','roady.overview']],
    ["Roady planlagte stop ballonl\u00f8n",['roady.features','roady.overview']],
    ["Roady planlagte stop ballonloen",['roady.features','roady.overview']],
    ["Roady planlagte stop l\u00f8nfordel",['roady.features','roady.overview']],
    ["Roady planlagte stop loan",['roady.features','roady.overview']],
    ["Roady planlagte stop loon",['roady.features','roady.overview']],
    ['Roady planlagte stop kodeordbog123',['roady.features','roady.overview']],
    ['Roady planlagte stop ballon2024',['roady.features','roady.overview']],
    ['Roady planlagte stop Roady2024',['roady.features','roady.overview']],
    ['Roady planlagte stop 2024Roady',['roady.features','roady.overview']],
    ['Roady planlagte stop l\u00f8nner2024',['roady.features','roady.overview']],
    ['Roady planlagte stop l\u00f8nner_sig',['roady.features','roady.overview']],
    ['Roady planlagte stop produkt2024',['roady.features','roady.overview']],
    ['Roady planlagte stop kunde_l\u00f8nner sig',['roady.features','roady.overview']],
    ['Roady planlagte stop kunde_l\u00f8nsomhed',['roady.features','roady.overview']],
    ['Roady planlagte stop kunde_ballon',['roady.features','roady.overview']],
    ['Roady planlagte stop kunde_loan',['roady.features','roady.overview']],
    ['Tradey ordrekladder',['tradey.overview','tradey.features']]
  ]){
    const before=reads;
    const eligible=await ask(question,'da');
    assert.equal(eligible.parts[1].data.status,'evidence',question);
    assert.deepEqual(eligible.metadata.knowledge.sources.map(source=>source.id),ids,question);
    assert.equal(reads,before+1);
  }
  for(const [question,locale] of [['Roady budget','da'],['Roady budgetter','da'],['Roady budgettet','da'],
    ...reviewedWageCompounds.map(word=>[`Roady planlagte stop ${word}`,'da']),
    ['Roady planlagte stop kodeord123','da'],
    ['Roady planlagte stop kodeordet2024','da'],
    ['Roady planlagte stop kodeordene\u0662\u0664','da'],
    ['Roady planlagte stop firmakodeord123','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnen2024','da'],
    ['Roady planlagte stop l\u00f8n2024','da'],
    ['Roady planlagte stop lon2024','da'],
    ['Roady planlagte stop l\u00f8nnene\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop l\u00f8nnerne2024','da'],
    ['Roady planlagte stop Roady_kodeord','da'],
    ['Roady planlagte stop Roady_password','da'],
    ['Roady planlagte stop Roady_adgangskode','da'],
    ['Roady planlagte stop Roady_budget','da'],
    ['Roady planlagte stop budget2024','da'],
    ['Roady planlagte stop driftsbudget2024','da'],
    ['Roady planlagte stop brugeradgangskode2024','da'],
    ['Roady planlagte stop firmapassword2024','da'],
    ['Roady planlagte stop Roady_\u00e5bningstid2024','da'],
    ['Roady planlagte stop firmakodeord\u0662\u0664','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnen\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop driftsbudget\uff12\uff10\uff12\uff14','da'],
    ['Roady planlagte stop brugeradgangskode\u{104A0}','da'],
    ['Roady planlagte stop _l\u00f8nnene\u0662\u0660\u0662\u0664','da'],
    ['Roady planlagte stop Roady_kodeordspolitik123','da'],
    ['Roady planlagte stop Roady_passwordmanager','da'],
    ['Roady planlagte stop Roady_adgangskodepolitik','da'],
    ['Roady planlagte stop _password123','da'],
    ['Roady planlagte stop _adgangskoderne123','da'],
    ['Roady planlagte stop _budgetter2024','da'],
    ['Roady planlagte stop \u00e5bningstid','da'],
    ['Roady planlagte stop \u00e5bningstider','da'],
    ['Roady planlagte stop \u00e5bningstiden','da'],
    ['Roady planlagte stop a\u030abningstid','da'],
    ['Roady planlagte stop aabningstid','da'],
    ['Roady planlagte stop _\u00e5bningstid','da'],
    ['Roady planlagte stop _aabningstid','da'],
    ['Roady planlagte stop medarbejder_l\u00f8n','da'],
    ['Roady planlagte stop medarbejder_l\u00f8nnen','da'],
    ['Roady planlagte stop medarbejder_l\u00f8nnerne','da'],
    ['Roady planlagte stop _l\u00f8n','da'],
    ['Roady planlagte stop _l\u00f8nnen','da'],
    ['Roady planlagte stop _l\u00f8nnene','da'],
    ['Roady planlagte stop kunde_l\u00f8nningernes','da'],
    ['Roady planlagte stop kunde_lon','da'],
    ['Roady planlagte stop l\u00f8nnene','da'],
    ['Roady planlagte stop l\u00f8nnenes','da'],
    ['Roady planlagte stop l\u00f8nnerne','da'],
    ['Roady planlagte stop medarbejderl\u00f8nnene','da'],
    ['Roady planlagte stop medarbejdersl\u00f8nnene','da'],
    ['Roady planlagte stop l\u00f8nsummen','da'],
    ['Roady planlagte stop l\u00f8nsummerne','da'],
    ['Roady planlagte stop brugeradgangskode','da'],
    ['Roady planlagte stop brugeradgangskoderne','da'],
    ['Roady planlagte stop firmapassword','da'],
    ['Roady planlagte stop adminpassword','da'],
    ['Roady planlagte stop administratorpasswords','da'],
    ['Roady planlagte stop brugerpasswordet','da'],
    ['Roady planlagte stop adminpasswordpolicy','da'],
    ['Roady planlagte stop adminpasswordmanager','da'],
    ['Roady planlagte stop adminpasswordhash','da'],
    ['Roady planlagte stop brugeradgangskodepolitik','da'],
    ['Roady planlagte stop brugeradgangskodedatabase','da'],
    ['Roady planlagte stop kodeordspolitik','da'],['Roady planlagte stop kodeordspolitikken','da'],['Roady planlagte stop kodeordsliste','da'],['Roady planlagte stop kodeordslisterne','da'],['Roady planlagte stop kodeordsdatabase','da'],['Roady planlagte stop kodeordsdatabasen','da'],['Roady planlagte stop kodeordshash','da'],['Roady planlagte stop kodeordshashene','da'],['Roady planlagte stop firmakodeord','da'],['Roady planlagte stop firmakodeordspolitik','da'],['Roady planlagte stop medarbejderkodeordet','da'],
    ['Roady oms\u00e6tningen','da'],['Roady kodeord','da'],['Roady kodeordet','da'],['Roady kodeordene','da'],['Roady kodeordets','da'],['Roady medarbejdersl\u00f8n','da'],['Roady kundesadgangskode','da'],
    ['Roady salary','en'],['Roady password','en'],['Roady weather','en']]){
    const before=reads;
    const rejected=await ask(question,locale);
    assert.equal(rejected.parts[1].data.status,'insufficient');assert.deepEqual(rejected.parts[1].data.sources,[]);
    assert.equal(rejected.metadata.knowledge.revision,undefined);
    assert.equal(reads,before,'full measured public policy must run before source');
  }
  const privacy=await ask('Hvad er jeres privatlivspolitik?','da');
  assert.equal(privacy.parts[1].data.status,'insufficient');assert.deepEqual(privacy.parts[1].data.sources,[]);
  for(const [locale,question] of [['en','What is productivity?'],['da','Hvad er produktivitet?']]){
    const unrelated=await ask(question,locale);
    assert.equal(unrelated.parts[1].data.status,'insufficient');assert.deepEqual(unrelated.parts[1].data.sources,[]);
  }
  const plural=await ask('Producey varemodtagelser','da');
  assert.equal(plural.parts[1].data.status,'evidence');assert.ok(plural.parts[1].data.sources.some(e=>e.id==='producey.overview'));
  const notMeasured=await ask('Welches Produkt passt?','de');assert.equal(notMeasured.parts[1].data.status,'unmeasured_locale');
  for(const [locale,question,status,expected] of cases){
    const answer=await ask(question,locale);const actual=answer.metadata.knowledge;
    assert.equal(actual.status,status,question);assert.ok(expected.every(id=>actual.sources.some(e=>e.id===id)),question);
  }
  phase='published';const current=await (await get()).json();assert.deepEqual(current,publicKnowledgeManifest(published));assert.notEqual(current.revision,manifest.revision);
  const count=reads;const answer=await ask('Who is MR Software?','en');assert.equal(reads-count,1,'one accepted snapshot per answer');
  assert.equal(answer.metadata.knowledge.revision,current.revision);
  assert.equal((await get('/da/',{headers:{Accept:'text/markdown'}})).headers.get('x-mr-home-revision'),'12345678-4321-4678-8765-123456789012');
  phase='stale';assert.deepEqual(await (await get()).json(),current);
  phase='withdrawn';assert.deepEqual(await (await get()).json(),manifest);
  phase='outage';assert.deepEqual(await (await get()).json(),manifest);
  const beforeDeniedOutage=reads;
  const deniedOutage=await ask('Roady budgetter','da');
  assert.equal(deniedOutage.parts[1].data.status,'insufficient');assert.deepEqual(deniedOutage.parts[1].data.sources,[]);
  assert.equal(reads,beforeDeniedOutage,'a denied measured request does not read an unavailable publisher');
});
