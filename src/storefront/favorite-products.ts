import {customerRequest,customerSignedIn} from './customer-session';

const FAVORITE_PRODUCTS_KEY='dokan_customer_favorite_product_ids_v1';
const FAVORITE_PRODUCTS_EVENT='dokan-favorite-products-change';
let accountIds:number[]=[];
let accountLoaded=false;
let accountLoad:Promise<void>|undefined;
let saving=Promise.resolve();

const tell=()=>window.dispatchEvent(new CustomEvent(FAVORITE_PRODUCTS_EVENT));

export function readFavoriteProductIds():number[]{
  if(customerSignedIn())return accountIds;
  try{
    const value=JSON.parse(localStorage.getItem(FAVORITE_PRODUCTS_KEY)||'[]');
    return Array.isArray(value)?[...new Set(value.map(Number).filter((id:number)=>Number.isInteger(id)&&id>0))]:[];
  }catch{return []}
}
export function loadFavoriteProductIds():Promise<void>{
  if(!customerSignedIn() || accountLoaded)return Promise.resolve();
  const token=localStorage.getItem('dokan_customer_token');
  return accountLoad ??= customerRequest<number[]>('/favorites').then(ids=>{
    if(token!==localStorage.getItem('dokan_customer_token'))return;
    accountIds=ids;accountLoaded=true;tell();
  }).finally(()=>{if(token===localStorage.getItem('dokan_customer_token'))accountLoad=undefined});
}
export function toggleFavoriteProductId(rawId:number):number[]{
  const id=Number(rawId);
  if(!Number.isInteger(id)||id<=0)return readFavoriteProductIds();
  const current=readFavoriteProductIds(), favorite=!current.includes(id);
  const next=favorite?[...current,id]:current.filter(value=>value!==id);
  if(customerSignedIn()){
    const token=localStorage.getItem('dokan_customer_token');
    accountIds=next;
    saving=saving.then(async ()=>{
      if(token!==localStorage.getItem('dokan_customer_token'))return;
      try {
        await customerRequest('/favorites/'+id,{method:'PUT',body:JSON.stringify({favorite})});
      } finally {
        if(token===localStorage.getItem('dokan_customer_token')){
          accountLoaded=false;
          await loadFavoriteProductIds();
        }
      }
    }).catch(()=>{});
  }else{
    try{localStorage.setItem(FAVORITE_PRODUCTS_KEY,JSON.stringify(next))}catch{}
  }
  tell();
  return next;
}
export function subscribeToFavoriteProducts(listener:()=>void):()=>void{
  const update=()=>listener();
  const session=()=>{accountIds=[];accountLoaded=false;accountLoad=undefined;update();void loadFavoriteProductIds().catch(()=>{})};
  window.addEventListener(FAVORITE_PRODUCTS_EVENT,update);
  window.addEventListener('dokan-customer-session',session);
  window.addEventListener('storage',update);
  void loadFavoriteProductIds().catch(()=>{});
  return()=>{
    window.removeEventListener(FAVORITE_PRODUCTS_EVENT,update);
    window.removeEventListener('dokan-customer-session',session);
    window.removeEventListener('storage',update);
  };
}
