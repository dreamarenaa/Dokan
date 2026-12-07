const FAVORITE_PRODUCTS_KEY='dokan_customer_favorite_product_ids_v1';
const FAVORITE_PRODUCTS_EVENT='dokan-favorite-products-change';

export function readFavoriteProductIds():number[]{
  try{
    const value=JSON.parse(localStorage.getItem(FAVORITE_PRODUCTS_KEY)||'[]');
    return Array.isArray(value)?[...new Set(value.map(Number).filter((id:number)=>Number.isInteger(id)&&id>0))]:[];
  }catch{return []}
}
export function toggleFavoriteProductId(rawId:number):number[]{
  const id=Number(rawId);
  if(!Number.isInteger(id)||id<=0)return readFavoriteProductIds();
  const current=readFavoriteProductIds();
  const next=current.includes(id)?current.filter(value=>value!==id):[...current,id];
  try{localStorage.setItem(FAVORITE_PRODUCTS_KEY,JSON.stringify(next))}catch{}
  window.dispatchEvent(new CustomEvent(FAVORITE_PRODUCTS_EVENT));
  return next;
}
export function subscribeToFavoriteProducts(listener:()=>void):()=>void{
  const update=()=>listener();
  window.addEventListener(FAVORITE_PRODUCTS_EVENT,update);
  window.addEventListener('storage',update);
  return()=>{window.removeEventListener(FAVORITE_PRODUCTS_EVENT,update);window.removeEventListener('storage',update)};
}
