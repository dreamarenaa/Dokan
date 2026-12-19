import StorefrontCart,{type CartGroup,type CartLine} from './StorefrontCart';
import {useEffect,useRef,useState} from 'react';
import {StorefrontShowcase} from './StorefrontLanding';
import ShopHeader from './ShopHeader';
import DokanLoader from '../DokanLoader';

type CatalogProduct={
  id:number;
  public_id:string;
  name:string;
  description?:string|null;
  tag?:string|null;
  stock?:number;
  sale_price?:number;
  min_sale_price?:number;
  max_sale_price?:number;
  avg_rating?:number|null;
  review_count?:number;
  image_count?:number;
  sold_count?:number;
  store_name:string;
  store_slug:string;
};

export default function StorefrontCatalog(){
  const [cart,setCart]=useState<CartGroup[]|null>(null);
  const [products,setProducts]=useState<CatalogProduct[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [nextOffset,setNextOffset]=useState<number|null>(null);
  const [hasMore,setHasMore]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const pageBusy=useRef(false);
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
  },[theme]);

  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/storefront/catalog?limit=36&offset=0',{signal:controller.signal})
      .then(async response=>{
        const body=await response.json();
        if(!response.ok)throw new Error(body.error||'ویترین محصولات دریافت نشد.');
        setProducts(Array.isArray(body.products)?body.products:[]);
        setNextOffset(Number.isSafeInteger(body.nextOffset)?body.nextOffset:null);
        setHasMore(body.hasMore===true);
      })
      .catch(reason=>{if(reason?.name!=='AbortError')setError(reason?.message||'بارگذاری ویترین ناموفق بود.')})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return()=>controller.abort();
  },[]);

  const loadNextPage=async()=>{
    if(pageBusy.current||!hasMore||nextOffset===null)return;
    pageBusy.current=true;setLoadingMore(true);
    try{
      const response=await fetch(`/api/storefront/catalog?limit=36&offset=${nextOffset}`);
      const body=await response.json();
      if(!response.ok)throw new Error(body.error||'بارگذاری ادامهٔ ویترین ناموفق بود.');
      setProducts(current=>[...current,...(Array.isArray(body.products)?body.products:[])]);
      setNextOffset(Number.isSafeInteger(body.nextOffset)?body.nextOffset:null);
      setHasMore(body.hasMore===true);
    }catch(reason){console.error('Catalog next page failed:',reason)}
    finally{pageBusy.current=false;setLoadingMore(false)}
  };


  const openStoreCart=()=>{
    const names=new Map(products.map(product=>[product.store_slug,product.store_name]));
    const groups:CartGroup[]=[];
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith('dokan_cart_'))continue;
      const slug=key.slice('dokan_cart_'.length);
      try{
        const items=JSON.parse(localStorage.getItem(key)||'[]');
        if(Array.isArray(items)&&items.length)groups.push({id:slug,slug,name:names.get(slug)||slug,items});
      }catch{}
    }
    history.pushState({dokanHomeCart:true},'',location.href);
    setCart(groups);
  };
  useEffect(()=>{
    const close=()=>setCart(null);
    window.addEventListener('popstate',close);
    return()=>window.removeEventListener('popstate',close);
  },[]);
  const saveGroups=(groups:CartGroup[])=>{
    for(const group of cart||[]){
      const items=groups.find(row=>row.slug===group.slug)?.items||[];
      localStorage.setItem('dokan_cart_'+group.slug,JSON.stringify(items));
    }
  };

  const openProduct=(item:{public_id:string;store_slug?:string|null})=>{
    if(!item.store_slug||!item.public_id)return;
    const url=new URL(`/store/${encodeURIComponent(item.store_slug)}`,window.location.origin);
    url.searchParams.set('product',item.public_id);
    url.searchParams.set('from','home');
    window.location.assign(url.pathname+url.search);
  };

  if(cart)return <StorefrontCart initialGroups={cart} darkMode={theme==='dark'} onClose={()=>history.back()}
    onChange={saveGroups} onCheckout={group=>{if(group.slug)location.assign('/store/'+encodeURIComponent(group.slug)+'?cart=1&checkout=1')}}
    onProduct={(item:CartLine,group)=>{if(group.slug&&item.publicId)openProduct({store_slug:group.slug,public_id:item.publicId})}}/>;
  return <main className="chsf-page chsf-catalog-page" dir="rtl">
    <div id="chsf-top"/>
    <ShopHeader theme={theme} action="close" showBack={false} showCheckoutCart onCart={openStoreCart} onToggleTheme={()=>setTheme(value=>value==='light'?'dark':'light')}/>
    {loading?<div className="chsf-catalog-state" role="status"><DokanLoader compact/></div>
      :error?<div className="chsf-catalog-state" role="alert">{error}</div>
      :products.length?<StorefrontShowcase products={products} onProduct={openProduct} heading="ویترین همه‌ی محصولات" showStoreFilter searchAtTop onlyAvailableByDefault stateStorageKey="dokan-home-state" onEndReached={loadNextPage}/>
      :<div className="chsf-catalog-state">هنوز محصولی برای نمایش وجود ندارد.</div>}
  </main>;
}
