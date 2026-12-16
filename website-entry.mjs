import { initialCatalog } from './commercial/shared/catalog.mjs';

const demoRoutes = {
  '/demos': '/',
  '/demos/tradey': '/tradey/offers/offer-1048/',
  '/demos/shippy': '/shippy/shipments/shp-2048/',
  '/demos/tradey/install': '/tradey/install/',
  '/demos/shippy/install': '/shippy/install/',
};
const products = new Set(['tradey', 'shippy']);
// Workslip is no longer offered as a product. Its old addresses lead to the
// plumbing customer story, which is where Workslip is shown now.
const workslipCase = '/stories/the-job/';
const retiredWorkslip = {
  '/products/workslip': workslipCase,
  '/da/products/workslip': '/da' + workslipCase,
  '/demo/workslip': workslipCase,
  '/da/demo/workslip': '/da' + workslipCase,
  '/demos/workslip': workslipCase,
  '/demos/workslip/install': workslipCase,
  '/pricing/workslip': workslipCase,
  '/features': '/da' + workslipCase,
};

export function publicCommercialEntry(request, url = new URL(request.url)) {
  if (url.hostname !== 'mrsoftware.dk') return null;
  const pathname = url.pathname.replace(/\/$/, '');
  const pricing = /^\/pricing(?:\/(tradey|shippy))?$/.exec(pathname);
  if (!Object.hasOwn(demoRoutes, pathname) && !pricing) return null;
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const target = new URL(pricing ? '/pricing/' : demoRoutes[pathname], 'https://demos.mrsoftware.dk');
  if (pricing) {
    const product = pricing[1] ?? url.searchParams.get('product');
    if (products.has(product)) {
      target.searchParams.set('product', product);
      const packageId = url.searchParams.get('package');
      if (initialCatalog.packages.some(item => item.id === packageId && item.product === product)) target.searchParams.set('package', packageId);
    }
  }
  return new Response(null, { status: 307, headers: { Location: target.href, 'Cache-Control': 'no-cache' } });
}

export function publicWebsiteEntry(request) {
  const url = new URL(request.url);
  const retired = retiredWorkslip[url.pathname.replace(/\/$/, '')];
  if (retired && ['mrsoftware.dk', 'www.mrsoftware.dk'].includes(url.hostname) && ['GET', 'HEAD'].includes(request.method)) {
    return Response.redirect('https://mrsoftware.dk' + retired + url.search, 301);
  }
  return publicCommercialEntry(request, url);
}

export function withWebsiteEntry(handler) {
  return (request, env, context) => publicWebsiteEntry(request) ?? handler(request, env, context);
}
