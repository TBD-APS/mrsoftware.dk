import { test, expect } from './fixtures.mjs';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from '../ux/fixtures.mjs';

const endpoint='https://demos.mrsoftware.dk/api/enquiries';
const localReady= p=>expect(p.locator('main')).toHaveAttribute('data-ready','true');
test('real company form and protected quote draft share the same ephemeral D1',async ({page,context,app})=>{
 const company=await startSite();
 try{
  await prepareContext(context,company.base);
  await page.route(app.privateBase+'**',r=>r.continue());
  let sent;
  await page.route(endpoint, async r=>{
   const req=r.request();
   const headers=await req.allHeaders();
   const method=req.method();
   const body=method==='POST'? req.postDataJSON():undefined;
   if(body) sent=body;
   const response=await app.request(method,'/api/enquiries',body,{
    headers:{Origin:'https://mrsoftware.dk', ...(headers['x-requested-with'] ? {'X-Requested-With':headers['x-requested-with']} : {}), ...(headers['access-control-request-method'] ? {'Access-Control-Request-Method':headers['access-control-request-method']} : {})},
    omitHeaders:method==='POST'?[]:['Cf-Access-Jwt-Assertion']
   });
   if(method==="POST") expect(response.status).toBe(201);
   const copy=Object.fromEntries(response.headers);
   if(copy['access-control-allow-origin'])copy['access-control-allow-origin']=headers.origin;
   await r.fulfill({status:response.status,headers:copy,body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(company.base.replace('dashboard.mrsoftware.dk','mrsoftware.dk')+'contact/#book-demo');
  await page.locator('#book-company').fill('Rehearsal North Quay');
  await page.locator('#book-name').fill('Ada Fixture');
  await page.locator('#book-email').fill('ada@example.test');
  await expect(page.locator('#book-product option[value=other]')).toBeEnabled();
  await page.locator('#book-product').selectOption('other');
  await page.locator('#book-message').fill('Isolated sales rehearsal only.');
  const form=page.locator('#book-demo-form');
  await form.getByRole('checkbox').check();
  await form.getByRole('button',{name:'Request a walkthrough'}).click();
  await expect(page.locator('#book-demo-result')).toBeVisible();
  expect(sent).toMatchObject({product:'other',packageId:'',email:'ada@example.test'});
  const replay=await app.call('POST','/api/enquiries',sent,{headers:{Origin:'https://mrsoftware.dk'}});
  expect(replay.status).toBe(200);
  await expect(page.locator('#book-demo-result')).toContainText(replay.body.reference);
  expect(await app.count('sales_enquiries')).toBe(1);
  expect(await app.count('sales_customers')).toBe(1);
  expect(await app.count('sales_opportunities')).toBe(1);
  const op=(await app.call('GET','/api/backoffice/state')).body.opportunities[0];
  expect(op.product).toBe('other');

  await page.goto(app.privateBase+'backoffice/');
  await localReady(page);
  await page.getByRole('link',{name:'Other enquiry',exact:true}).click();
  await expect(page).toHaveURL(new RegExp(op.id));
  await expect(page.getByRole('link',{name:'New quote',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Choose product',exact:true}).click();
  await page.getByLabel('Product',{exact:true}).selectOption('workslip');
  await page.getByRole('button',{name:'Save opportunity',exact:true}).click();
  await expect(page.getByRole('link',{name:'New quote',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'New quote',exact:true}).click();
  await expect(page.getByLabel('Package',{exact:true})).toHaveValue('workslip-core');
  await page.getByLabel('Valid until').fill('2030-12-31');
  const saves = [];
  await page.route(app.privateBase + "api/backoffice/quotes", async route => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    saves.push(request.postDataJSON().requestId);
    const response = await route.fetch();
    expect(response.status()).toBe(saves.length === 1 ? 201 : 200);
    if (saves.length === 1) return route.abort("failed");
    await route.fulfill({ response });
  });
  await page.getByRole('button',{name:'Save quote',exact:true}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Save quote", exact: true }).click();
  await expect(page.locator('#workspace-result')).toContainText('Quote saved');
  expect(saves).toHaveLength(2);
  expect(saves[0]).toBe(saves[1]);
  expect(await app.count('sales_quote_receipts')).toBe(1);
  const workspace=(await app.call('GET','/api/backoffice/state')).body;
  expect(workspace.opportunities[0]).toMatchObject({id:op.id,product:'workslip'});
  expect(workspace.quotes).toHaveLength(1);
  expect(workspace.quotes[0]).toMatchObject({status:'draft',opportunityId:op.id,snapshot:{package:{id:'workslip-core',product:'workslip'}}});
  await page.reload();await localReady(page);
  await expect(page.locator('#quote-preview')).toContainText('Rehearsal North Quay');
 }finally{await company.close()}
});

