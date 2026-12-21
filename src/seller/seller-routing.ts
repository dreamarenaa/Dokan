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
