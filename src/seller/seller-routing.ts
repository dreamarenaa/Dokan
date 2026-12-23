export const isSellerHost = (hostname = window.location.hostname) =>
  hostname === 'store.dokan.one' || hostname === 'store.localhost';
export const isDemoPath = (pathname = window.location.pathname) => /^\/demo(?:\/|$)/.test(pathname);
export const isNewDemoPath = (pathname = window.location.pathname) => /^\/demo\/new(?:\/|$)/.test(pathname);
export const isOldSellerPath = (pathname = window.location.pathname) => /^\/seller(?:\/|$)/.test(pathname);
export const sellerPortalUrl = 'https://store.dokan.one/';
export const publicStoreOrigin = (url = new URL(window.location.href)) => {
  if(url.hostname==='store.dokan.one')return 'https://dokan.one';
  if(url.hostname==='store.localhost'){url.hostname='localhost';return url.origin}
  return url.origin;
};

// These names are used by the seller entry point, legacy/demo routes or static/API assets.
const reservedSellerSlugs = new Set([
  'demo','seller','store','api','media','assets','fonts','storefront-products',
  'reviews-preview','questions-preview','checkout-preview','cart-preview',
]);
export const isSellerDashboardSlug = (slug: unknown): slug is string =>
  typeof slug === 'string' && /^[-_a-z0-9]{3,64}$/.test(slug) && !reservedSellerSlugs.has(slug);
// A legacy store with a reserved/invalid slug remains manageable from the root.
export const sellerDashboardPath = (slug: unknown) => isSellerDashboardSlug(slug) ? '/' + slug : '/';
