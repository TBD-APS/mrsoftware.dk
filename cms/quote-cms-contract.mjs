import {readJson} from '../commercial/server/validation.mjs';

const exact = (value,keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const text = (value,max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const plain = (value,max) => exact(value,['kind','text']) && value.kind === 'plain' &&
  text(value.text,max) && !/[<>\u0000-\u001f\u007f]/u.test(value.text);
export function quoteDraft(content,version) {
  return exact(content,['schemaVersion','catalogueVersion','da']) && content.schemaVersion === 'v2' &&
    content.catalogueVersion === version && exact(content.da,['fields']) &&
    exact(content.da.fields,['cms_7q2w9tmk','cms_8s3h6nvp']) &&
    plain(content.da.fields.cms_7q2w9tmk,120) && plain(content.da.fields.cms_8s3h6nvp,40);
}

// No CMS credential, cookie, caller-selected destination or redirects reach the public catalogue.
// If it is unavailable or ceases to be quote-only, editing remains possible, preview does not.
export async function quoteCatalog(fetcher,origin,signal) {
  if (origin !== 'https://shop.mrsoftware.dk') return null;
  try {
    const response = await fetcher(new URL('/api/v1/shop/mr-software/catalog',origin),{
      method:'GET',credentials:'omit',redirect:'error',headers:{Accept:'application/json'},
      signal:AbortSignal.any([signal,AbortSignal.timeout(4000)]),
    });
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.startsWith('application/json')) return null;
    const value = await readJson(response,{limit:512*1024});
    if (value?.site !== 'mr-software' || value.currency !== 'DKK' || value.vatRateBp !== 2500 ||
        value.priceBasis !== 'excluding_vat' || !text(value.source,40) || !Array.isArray(value.items) ||
        value.items.length < 1 || value.items.length > 50) return null;
    const items = [];
    for (const row of value.items) {
      if (!row || typeof row.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(row.id) ||
        typeof row.sku !== 'string' || !/^[A-Z0-9][A-Z0-9-]{1,63}$/.test(row.sku) ||
        typeof row.product !== 'string' || !/^[a-z0-9][a-z0-9-]{1,39}$/.test(row.product) ||
        !text(row.name,80) || !text(row.title,200) || typeof row.description !== 'string' || row.description.length > 4000 ||
        !text(row.fulfillmentKind,40) || !['month','year','one_time'].includes(row.billingInterval) ||
        row.checkoutMode !== 'quote' || row.netMinor !== 0 || row.vatMinor !== 0 || row.grossMinor !== 0 ||
        row.quoteUrl !== 'https://mrsoftware.dk/da/products/' + row.product + '/') return null;
      const {id,sku,product,name,title,description,fulfillmentKind,billingInterval,checkoutMode,netMinor,vatMinor,grossMinor,quoteUrl} = row;
      items.push({id,sku,product,name,title,description,fulfillmentKind,billingInterval,checkoutMode,netMinor,vatMinor,grossMinor,quoteUrl});
    }
    if (new Set(items.map(row=>row.id)).size !== items.length || new Set(items.map(row=>row.sku)).size !== items.length ||
        !items.some(row=>row.id === value.featuredId)) return null;
    return {site:value.site,currency:value.currency,vatRateBp:value.vatRateBp,priceBasis:value.priceBasis,
      featuredId:value.featuredId,source:value.source,items};
  } catch { return null; }
}
