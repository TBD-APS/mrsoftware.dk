import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
const sources = new Map([
  ['/', ['text/html; charset=utf-8', new URL('../fixtures/room-article-browser/index.html', import.meta.url)]],
  ['/room-editor.css', ['text/css; charset=utf-8', new URL('../../cms/room-browser/room-editor.css', import.meta.url)]],
  ['/room-articles.js', ['text/javascript; charset=utf-8', new URL('../../cms/room-browser/room-articles.js', import.meta.url)]],
  ['/room-article-frame.js',['text/javascript; charset=utf-8',new URL('../../cms/room-browser/room-article-frame.js',import.meta.url)]],
]);
async function fixture(page, mode = '', frameRoute=null) {
  const server = createServer(async (req,res) => {
    const source = sources.get(new URL(req.url, 'http://127.0.0.1').pathname);
    if (!source) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type':source[0], 'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'});res.end(await readFile(source[1]));
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : frameRoute && route.request().url().startsWith('https://hernordic.com/_private/cms-article-preview/')?frameRoute(route,origin):route.abort());
  try { await page.goto(`${origin}/?mode=${mode}`); await page.waitForFunction(()=>window.fixture); return async()=>{await new Promise(resolve=>{server.close(resolve); server.closeAllConnections();});}; }
  catch(error){server.close();throw error;}
}

test('isolated articles preserve typed references and use exact saved preview, not optimistic publication', async ({page}) => {
  const close=await fixture(page);
  try {
    await expect(page.getByRole('button',{name:'Dansk artikel · DA · Kladde'})).toBeVisible();
    await page.getByLabel('Sprog',{exact:true}).selectOption('en');
    await expect(page.getByRole('button',{name:'Dansk artikel · DA · Kladde'})).not.toBeVisible();
    await page.getByLabel('Sprog',{exact:true}).selectOption('');
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();
    await expect(page.getByLabel('Slug',{exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'Vis gemt kladde'}).click();
    await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).toContainText('Privat gemt version 2');
    await page.getByLabel('Titel',{exact:true}).first().fill('Ny privat titel');
    await expect(page.getByRole('button',{name:'Vis gemt kladde'})).toBeDisabled();
    await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).not.toBeVisible();
    await page.getByRole('button',{name:'Flyt op blok 2'}).click();
    await page.getByLabel('Bloktype').selectOption('note');
    await page.getByRole('button',{name:'Tilføj blok'}).click();
    await page.getByRole('button',{name:'Fjern blok 4'}).click();
    await page.evaluate(()=>window.fixture.fault.loseNext=true);
    await page.getByRole('button',{name:'Gem kladde'}).click();
    await expect(page.getByRole('button',{name:'Prøv samme handling igen'})).toBeVisible();
    await expect(page.getByLabel('Titel',{exact:true}).first()).toBeDisabled();
    await expect(page.getByText('Gemt version 2 · Udgivet version 1')).toBeVisible();
    await page.getByRole('button',{name:'Prøv samme handling igen'}).click();
    await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    const saved=await page.evaluate(()=>({mutations:window.fixture.requests.filter(r=>r.operation==='mutate').map(r=>r.body.mutation), entry:window.fixture.entries[0]}));
    expect(saved.mutations).toHaveLength(2); expect(saved.mutations[0]).toEqual(saved.mutations[1]);
    expect(saved.entry.draft.body.map(x=>x.type)).toEqual(['model','paragraph','list']);
    expect(saved.entry.draft.body[0].assetId).toBe('a'.repeat(64)+'.glb'); expect(saved.entry.draft.body[2].ordered).toBe(true);
    expect(saved.entry.draft.relatedProductIds).toEqual(['00000000-0000-0000-0000-000000000001']);
    expect(saved.entry.draft.relatedContentIds).toEqual(['related-article']); expect(saved.entry.draft.seoTitle).toBe('SEO'); expect(saved.entry.draft.sources[0].publisher).toBe('Udgiver');
    expect(saved.entry.published.input.title).toBe('Tidligere udgivet');
    await page.evaluate(()=>window.fixture.fault.wrongPreview=true); await page.getByRole('button',{name:'Vis gemt kladde'}).click();
    await expect(page.getByRole('alert')).toContainText('nyere version'); expect(await page.evaluate(()=>window.fixture.previews.length)).toBe(1);
    await page.evaluate(()=>window.fixture.fault.wrongPreview=false); await page.getByRole('button',{name:'Vis gemt kladde'}).click();
    await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).toContainText('Ny privat titel');
    await page.getByLabel('Titel',{exact:true}).first().fill('Eksakt konflikt'); await page.evaluate(()=>window.fixture.fault.staleNext=true);
    await page.getByRole('button',{name:'Gem kladde'}).click(); await expect(page.getByRole('alert')).toContainText('nyere version');
    await page.getByRole('button',{name:'Genindlæs / kassér lokale ændringer'}).click(); await expect(page.getByLabel('Titel',{exact:true}).first()).toHaveValue('Ny privat titel');
    await page.getByRole('button',{name:'Godkend til udgivelse'}).click(); await expect(page.getByRole('button',{name:'Udgiv godkendt artikel'})).toBeVisible();
    await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    await page.getByRole('button',{name:'Udgiv godkendt artikel'}).click(); await expect(page.getByText('Gemt version 3 · Udgivet version 3')).toBeVisible();
    // New article and locale remain independent of old publication.
    await page.getByRole('button',{name:'Ny artikel'}).click(); await page.getByLabel('Titel',{exact:true}).first().fill('Ny engelsk artikel');
    await page.getByLabel('Indledning',{exact:true}).fill('Ny introtekst'); await page.getByLabel('Slug',{exact:true}).fill('new-english'); await page.getByLabel('Artikelens sprog').selectOption('en');
    await page.getByRole('button',{name:'Gem kladde'}).click(); await expect(page.getByText('Gemt version 1 · Ikke udgivet')).toBeVisible();
  } finally { await close(); }
});

test('read scope cannot mutate and foreign installation opens nothing', async ({page})=>{
  let close=await fixture(page,'read');
  try {
    await page.getByRole('button',{name:'English article · EN · Kladde'}).click();
    await expect(page.getByLabel('Titel',{exact:true}).first()).toBeDisabled();
    await expect(page.getByRole('button',{name:'Gem kladde'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Godkend til udgivelse'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Ny artikel'})).not.toBeVisible();
    await page.getByRole('button',{name:'Vis gemt kladde'}).click(); await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).toContainText('English article');
    expect(await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').length)).toBe(0);
  } finally { await close(); }
  close=await fixture(page,'foreign');
  try { await expect(page.locator('#articles')).not.toBeVisible(); expect(await page.evaluate(()=>window.fixture.requests.length)).toBe(0); } finally { await close(); }
});

test('flagged historical publication warning retains locked address and valid replacement draft editing',async({page})=>{
  const close=await fixture(page,'flagged');
  try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();
    await expect(page.getByText('Den tidligere udgivelse er bevaret, men skjult her indtil en særskilt gennemgang.',{exact:false})).toBeVisible();
    await expect(page.getByLabel('Slug',{exact:true})).toBeDisabled();
    await page.getByLabel('Titel',{exact:true}).first().fill('Gennemgået erstatning');
    await page.getByRole('button',{name:'Gem kladde'}).click();
    await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    const state=await page.evaluate(()=>window.fixture.entries[0]);
    expect(state.draft.title).toBe('Gennemgået erstatning');expect(state.published.contentWithheld).toBe(true);
    expect(Object.keys(state.published.input).sort()).toEqual(['locale','slug']);
  }finally{await close();}
});
test('saved receipt survives malformed list refresh, retries only list; revoked read clears private editor',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();await page.getByLabel('Titel',{exact:true}).first().fill('Confirmed edit');
    await page.evaluate(()=>window.fixture.fault.listFailure='invalid_request');await page.getByRole('button',{name:'Gem kladde'}).click();
    await expect(page.getByText('Artikellisten kunne ikke opdateres.',{exact:false})).toBeVisible();await expect(page.getByLabel('Titel',{exact:true}).first()).toBeEnabled();
    await page.getByRole('button',{name:'Opdater artikelliste'}).click();await expect(page.getByText('Artikellisten er opdateret.')).toBeVisible();
    expect(await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').length)).toBe(1);
    await page.getByLabel('Titel',{exact:true}).first().fill('Saved before revocation');await page.evaluate(()=>window.fixture.fault.listFailure='forbidden');await page.getByRole('button',{name:'Gem kladde'}).click();
    await expect(page.getByText('Adgangen kunne ikke bekræftes igen.',{exact:false})).toBeVisible();await expect(page.getByLabel('Titel',{exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Ny artikel'})).not.toBeVisible();
  }finally{await close();}
});
test('local list whitespace survives repaint; archive fixture refuses revival',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();const field=page.getByLabel('Punkter – ét pr. linje');const raw='  One  \n\nTwo \n';await field.fill(raw);
    await page.getByRole('button',{name:'Flyt op blok 3'}).click();await expect(field).toHaveValue(raw);
    await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();expect(await page.evaluate(()=>window.fixture.entries[0].draft.body.find(x=>x.type==='list').items)).toEqual(['One','Two']);
    const denied=await page.evaluate(async()=>{const old=window.fixture.entries[2];try{await window.fixture.request('mutate',{mutation:{key:'fixture-unique',action:'edit',id:old.id,expectedToken:old.editToken,input:old.draft}});return false;}catch(error){return error.message==='stale_version';}});expect(denied).toBe(true);
    expect(await page.evaluate(()=>window.fixture.entries[2].status)).toBe('archived');
  }finally{await close();}
});
test('definitive 400 mutation validation allows correction without losing raw draft; ambiguous error stays conflicted',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();const title=page.getByLabel('Titel',{exact:true}).first();const list=page.getByLabel('Punkter – ét pr. linje');const raw='  One  \n\nTwo \n';
    await title.fill('Correction needed');await list.fill(raw);await page.evaluate(()=>window.fixture.fault.validationFailure=true);await page.getByRole('button',{name:'Gem kladde'}).click();
    await expect(page.getByRole('alert')).toContainText('Kontrollér felterne');await expect(title).toBeEnabled();await expect(list).toHaveValue(raw);await title.fill('Corrected');await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    const keys=await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').map(x=>x.body.mutation.key));expect(keys).toHaveLength(2);expect(keys[0]).not.toBe(keys[1]);
    await title.fill('Ambiguous');await page.evaluate(()=>window.fixture.fault.ambiguousFailure=true);await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByRole('alert')).toContainText('Kontrollér felterne');await expect(title).toBeDisabled();
  }finally{await close();}
});
test('definitive 400 release rejection is safely retryable, but real transition conflict remains locked',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();
    for(const [name,state] of [['Godkend til udgivelse','in_review'],['Udgiv godkendt artikel','published'],['Arkivér artikel','archived']]){
      const button=page.getByRole('button',{name});const before=await page.evaluate(()=>structuredClone(window.fixture.entries[0]));
      await page.evaluate(()=>window.fixture.fault.validationFailure=true);await button.click();await expect(page.getByRole('alert')).toContainText('Kontrollér felterne');await expect(button).toBeEnabled();
      expect(await page.evaluate(()=>window.fixture.entries[0])).toEqual(before);
      await button.click();await expect.poll(()=>page.evaluate(()=>window.fixture.entries[0].status)).toBe(state);
    }
    const keys=await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').map(x=>x.body.mutation.key));expect(new Set(keys).size).toBe(6);
    await page.getByRole('button',{name:'English article · EN · Kladde'}).click();const review=page.getByRole('button',{name:'Godkend til udgivelse'});
    await page.evaluate(()=>window.fixture.fault.transitionFailure=true);await review.click();await expect(page.getByRole('alert')).toContainText('Handlingen kan ikke gennemføres');await expect(review).toBeDisabled();
  }finally{await close();}
});
test('local edit during pending preview cancels quietly, actual stale broker revision still errors',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();const title=page.getByLabel('Titel',{exact:true}).first();
    await page.evaluate(()=>window.fixture.fault.holdPreview=true);await page.getByRole('button',{name:'Vis gemt kladde'}).click();await page.waitForFunction(()=>typeof window.fixture.releasePreview==='function');
    // Synthetic input simulates a queued edit arriving while controls are temporarily disabled.
    await title.evaluate(node=>{node.value='Lokalt ændret';node.dispatchEvent(new Event('input',{bubbles:true}));});await page.evaluate(()=>window.fixture.releasePreview());
    await expect(title).toBeEnabled();await expect(title).toHaveValue('Lokalt ændret');await expect(page.getByRole('alert')).not.toBeVisible();await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).not.toBeVisible();
    await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    await page.evaluate(()=>window.fixture.fault.wrongPreview=true);await page.getByRole('button',{name:'Vis gemt kladde'}).click();await expect(page.getByRole('alert')).toContainText('nyere version');
  }finally{await close();}
});
test('preview fixture hold is one-shot and separately rearmed requests release together',async({page})=>{
  const close=await fixture(page);try{
    const result=await page.evaluate(async()=>{
      const entry=window.fixture.entries[0],input={id:entry.id,editToken:entry.editToken,version:entry.version};const request=()=>window.fixture.request('preview',input);
      window.fixture.fault.holdPreview=true;let firstDone=false;const first=request().then(value=>{firstDone=true;return value;});
      const unheld=await request();if(firstDone||unheld.id!==entry.id)return false;
      window.fixture.fault.holdPreview=true;let secondDone=false;const second=request().then(value=>{secondDone=true;return value;});
      // A fulfilled fixture request queues its then callback before this microtask.
      // Both independently armed requests must still be pending before release.
      await new Promise(resolve=>queueMicrotask(resolve));const bothHeld=!firstDone&&!secondDone&&!window.fixture.fault.holdPreview;
      window.fixture.releasePreview();const released=await Promise.all([first,second]);
      return bothHeld&&released.every(value=>value.id===entry.id)&&!window.fixture.releasePreview;
    });expect(result).toBe(true);
  }finally{await close();}
});
test('held preview captures exact saved request revision before concurrent edit',async({page})=>{
  const close=await fixture(page);try{
    const result=await page.evaluate(async()=>{
      const entry=window.fixture.entries[0],old=structuredClone(entry),input={id:old.id,editToken:old.editToken,version:old.version};
      window.fixture.fault.holdPreview=true;const held=window.fixture.request('preview',input);
      await window.fixture.request('mutate',{mutation:{key:'fixture-new-edit',action:'edit',id:old.id,expectedToken:old.editToken,input:{...old.draft,title:'Concurrent change'}}});
      window.fixture.releasePreview();const previous=await held;const current=window.fixture.entries[0];return {previous,old,current};
    });expect(result.previous.version).toBe(result.old.version);expect(result.previous.editToken).toBe(result.old.editToken);expect(result.previous.draft).toEqual(result.old.draft);
    expect(result.current.version).toBe(result.old.version+1);expect(result.current.editToken).not.toBe(result.old.editToken);expect(result.current.draft.title).toBe('Concurrent change');
  }finally{await close();}
});
test('lost renderer redemption response retains saved draft and explicitly opens a new ticket',async({page})=>{
  const spent=[];const challenge='b'.repeat(64),selection={id:'first-article',editToken:'00000000-0000-4000-8000-000000000001',version:2};
  const close=await fixture(page,'ticket-loss',async(route,parentOrigin)=>{
    const opaque=new URL(route.request().url()).pathname.split('/').at(-1);
    // Independent route simulation records redemption as spent before losing its response.
    if(spent.includes(opaque))return route.fulfill({status:409,body:'Already spent'});
    spent.push(opaque);
    if(spent.length===1)return route.abort('failed');
    const exact={...selection,ticket:opaque,challenge};
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta name="robots" content="noindex"><script>
      const exact=${JSON.stringify(exact)},origin=${JSON.stringify(parentOrigin)};
      addEventListener('message',event=>{if(event.source!==parent||event.origin!==origin||event.data.type!=='room-article-preview'||event.data.ticket!==exact.ticket)return;
        parent.postMessage({type:'room-article-preview-rendered',...exact},origin);});
      parent.postMessage({type:'room-article-preview-ready',...exact},origin);
    </script>`});
  });
  try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();const preview=page.getByRole('button',{name:'Vis gemt kladde'});
    const saved=await page.evaluate(()=>structuredClone(window.fixture.entries[0]));await preview.click();
    await expect.poll(()=>spent.length).toBe(1);
    await expect(page.getByRole('alert')).toContainText('Åbn en ny forhåndsvisning');await expect(preview).toBeEnabled();
    await expect(page.locator('iframe')).toHaveCount(0);expect(await page.evaluate(()=>window.fixture.entries[0])).toEqual(saved);
    expect(await page.evaluate(()=>window.fixture.launches.length)).toBe(1);expect(await page.evaluate(()=>window.fixture.authorizations.length)).toBe(0);
    // The operator, not an automatic retry, requests the fresh launch.
    await preview.click();await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).toContainText('Privat gemt version 2');
    const state=await page.evaluate(()=>({launches:window.fixture.launches,authorizations:window.fixture.authorizations,entry:window.fixture.entries[0],mutations:window.fixture.requests.filter(x=>x.operation==='mutate')}));
    expect(spent).toHaveLength(2);expect(spent[0]).not.toBe(spent[1]);expect(state.launches[0].input).toEqual(state.launches[1].input);
    expect(state.authorizations).toHaveLength(1);expect(state.authorizations[0].ticket).toBe(spent[1]);expect(state.entry).toEqual(saved);expect(state.mutations).toEqual([]);
    // Explicit new launches still require current access; a verified denial clears the private editor.
    await page.evaluate(()=>window.fixture.revokeTicketAccess());await preview.click();
    await expect(page.getByRole('alert')).toContainText('Log ind igen');await expect(page.getByLabel('Titel',{exact:true})).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);expect(spent).toHaveLength(2);expect(await page.evaluate(()=>window.fixture.entries[0])).toEqual(saved);
  }finally{await close();}
});
test('ambiguous save access message keeps the exact pending receipt; a real malformed 403 closes private read',async({page})=>{
  const close=await fixture(page);try{
    await page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();const title=page.getByLabel('Titel',{exact:true}).first();
    await title.fill('Unconfirmed edit');await page.evaluate(()=>window.fixture.fault.mutateAccessFailure='plain');
    await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByRole('alert')).toContainText('Forbindelsen blev afbrudt');
    await expect(title).toHaveValue('Unconfirmed edit');await expect(title).toBeDisabled();await expect(page.getByRole('button',{name:'Prøv samme handling igen'})).toBeVisible();
    await page.getByRole('button',{name:'Prøv samme handling igen'}).click();await expect(page.getByText('Gemt version 3 · Udgivet version 1')).toBeVisible();
    const writes=await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').map(x=>x.body.mutation));expect(writes).toHaveLength(2);expect(writes[0]).toEqual(writes[1]);
    await title.fill('Uncertain request after access denial');await page.evaluate(()=>window.fixture.fault.mutateAccessFailure='malformed');
    await page.getByRole('button',{name:'Gem kladde'}).click();await expect(page.getByRole('alert')).toContainText('Din konto har ikke adgang');
    await expect(title).toHaveCount(0);await expect(page.getByRole('button',{name:'Prøv samme handling igen'})).toHaveCount(0);
    expect(await page.evaluate(()=>window.fixture.entries[0].draft.title)).toBe('Unconfirmed edit');
    expect(await page.evaluate(()=>window.fixture.requests.filter(x=>x.operation==='mutate').length)).toBe(3);
  }finally{await close();}
});
test('late verified read denial revokes the same dirty mount, not a replaced authenticated mount',async({page})=>{
  const close=await fixture(page);try{
    const open=()=>page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();
    const title=page.getByLabel('Titel',{exact:true}).first(),preview=page.getByRole('button',{name:'Vis gemt kladde'});
    await open();await page.evaluate(()=>{window.fixture.fault.holdPreview=true;window.fixture.fault.previewAccessFailure=403;});
    await preview.click();await page.waitForFunction(()=>typeof window.fixture.releasePreview==='function');
    // New authenticated mount on the same DOM root supersedes the earlier response.
    await page.evaluate(()=>window.fixture.remount());await open();await page.evaluate(()=>window.fixture.releasePreview());
    await page.waitForFunction(()=>window.fixture.deniedPreviews===1);await page.evaluate(()=>new Promise(requestAnimationFrame));
    await expect(title).toBeEnabled();await expect(title).toHaveValue('Dansk artikel');await expect(page.getByRole('alert')).not.toBeVisible();
    // In the same mount, local dirty cancellation is not a new identity or permission boundary.
    await page.evaluate(()=>{window.fixture.fault.holdPreview=true;window.fixture.fault.previewAccessFailure=401;});
    await preview.click();await page.waitForFunction(()=>typeof window.fixture.releasePreview==='function');
    await title.evaluate(node=>{node.value='Queued private edit';node.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.evaluate(()=>window.fixture.releasePreview());await expect(page.getByRole('alert')).toContainText('Log ind igen');
    await expect(title).toHaveCount(0);await expect(page.getByRole('region',{name:'Privat gemt forhåndsvisning'})).not.toBeVisible();
    expect(await page.evaluate(()=>window.fixture.entries[0].draft.title)).toBe('Dansk artikel');
  }finally{await close();}
});
async function readyPrivateFixture(route,parentOrigin){
  const opaque=new URL(route.request().url()).pathname.split('/').at(-1);
  const proof={id:'first-article',editToken:'00000000-0000-4000-8000-000000000001',version:2,ticket:opaque,challenge:'b'.repeat(64)};
  const script='const exact='+JSON.stringify(proof)+',origin='+JSON.stringify(parentOrigin)+';'+
    "addEventListener('message',event=>{if(event.source===parent&&event.origin===origin&&event.data.type==='room-article-preview'&&event.data.ticket===exact.ticket)parent.postMessage({type:'room-article-preview-rendered',...exact},origin);});"+
    "parent.postMessage({type:'room-article-preview-ready',...exact},origin);";
  return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta name="robots" content="noindex"><script>'+script+'</script>'});
}
test('renderer reauthorization checks access after redemption even if the frame has been locally cancelled',async({page})=>{
  const close=await fixture(page,'ticket-loss',readyPrivateFixture);try{
    const open=()=>page.getByRole('button',{name:'Dansk artikel · DA · Kladde'}).click();
    const title=page.getByLabel('Titel',{exact:true}).first(),preview=page.getByRole('button',{name:'Vis gemt kladde'});
    await open();await page.evaluate(()=>window.fixture.fault.holdAuthorization=true);await preview.click();
    await page.waitForFunction(()=>typeof window.fixture.releaseAuthorization==='function');await expect(page.locator('iframe')).toHaveCount(1);
    // Redeemed frame is ready but the current user loses access before authorization completes.
    await page.evaluate(()=>{window.fixture.revokeTicketAccess();window.fixture.releaseAuthorization();});
    await expect(page.getByRole('alert')).toContainText('Log ind igen');await expect(title).toHaveCount(0);await expect(page.locator('iframe')).toHaveCount(0);
    expect(await page.evaluate(()=>window.fixture.authorizations.length)).toBe(0);
    // Re-authenticate in a new mount, then let a real denial arrive after local cancellation.
    await page.evaluate(()=>window.fixture.remount());await open();await page.evaluate(()=>window.fixture.fault.holdAuthorization=true);await preview.click();
    await page.waitForFunction(()=>typeof window.fixture.releaseAuthorization==='function');
    await title.evaluate(node=>{node.value='Queued edit before cancellation';node.dispatchEvent(new Event('input',{bubbles:true}));});
    await expect(page.locator('iframe')).toHaveCount(0);await expect(title).toHaveValue('Queued edit before cancellation');
    await page.evaluate(()=>{window.fixture.revokeTicketAccess();window.fixture.releaseAuthorization();});
    await expect(page.getByRole('alert')).toContainText('Log ind igen');await expect(title).toHaveCount(0);
    expect(await page.evaluate(()=>window.fixture.deniedAuthorizations)).toBe(2);
    // A previous authenticated mount may report its own refusal after a new session opens.
    await page.evaluate(()=>window.fixture.remount());await open();await page.evaluate(()=>window.fixture.fault.holdAuthorization=true);await preview.click();
    await page.waitForFunction(()=>typeof window.fixture.releaseAuthorization==='function');
    await page.evaluate(async()=>{window.fixture.revokeTicketAccess();await window.fixture.remount();});await open();
    await page.evaluate(()=>window.fixture.releaseAuthorization());await page.waitForFunction(()=>window.fixture.deniedAuthorizations===3);
    await page.evaluate(()=>new Promise(requestAnimationFrame));await expect(title).toBeEnabled();await expect(title).toHaveValue('Dansk artikel');
    await expect(page.getByRole('alert')).not.toBeVisible();await expect(page.locator('iframe')).toHaveCount(0);
    const state=await page.evaluate(()=>({authorized:window.fixture.authorizations,attempts:window.fixture.authorizationAttempts,mutations:window.fixture.requests.filter(x=>x.operation==='mutate'),entry:window.fixture.entries[0]}));
    expect(state.authorized).toEqual([]);expect(state.attempts).toHaveLength(3);expect(state.mutations).toEqual([]);expect(state.entry.draft.title).toBe('Dansk artikel');
  }finally{await close();}
});
