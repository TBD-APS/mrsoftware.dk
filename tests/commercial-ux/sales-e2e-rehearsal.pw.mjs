import { test, expect } from './fixtures.mjs';
import { startSite } from '../../tools/ux-site.mjs';
import { prepareContext } from '../ux/fixtures.mjs';

const endpoint='https://demos.mrsoftware.dk/api/enquiries';
test('the public company enquiry still persists one replay-safe receipt',async ({page,context,app})=>{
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
  const opportunity = await app.db.prepare('SELECT document FROM sales_opportunities').first();
  expect(JSON.parse(opportunity.document).product).toBe('other');
  expect((await app.call('GET', '/api/backoffice/state')).status).toBe(404);
 }finally{await company.close()}
});

