export function rememberStorefrontOrigin(){
  if(/^\/(?:store|s)\/[^/]+/.test(location.pathname)){
    const url=new URL(location.href);
    url.searchParams.delete('cart');url.searchParams.delete('checkout');
    sessionStorage.setItem('dokan_profile_origin',url.pathname+url.search+url.hash);
  }
}
export function openCustomerProfileMenu(){
  rememberStorefrontOrigin();
  window.location.assign('/account');
}
export function returnToStorefrontOrigin(){
  const origin=sessionStorage.getItem('dokan_profile_origin');
  if(origin&&/^\/(?:store|s)\/[^/]+/.test(origin)&&!origin.includes('\\'))window.location.assign(origin);
  else window.location.assign('/');
}
