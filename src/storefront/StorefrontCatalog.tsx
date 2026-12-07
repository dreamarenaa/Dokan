import {useEffect,useState} from 'react';
import {StorefrontShowcase,StorefrontBottomNav} from './StorefrontLanding';
import {openCustomerProfileMenu} from './CustomerProfileMenu';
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
  const [products,setProducts]=useState<CatalogProduct[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
  },[theme]);

  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/storefront/catalog',{signal:controller.signal})
      .then(async response=>{
        const body=await response.json();
        if(!response.ok)throw new Error(body.error||'ویترین محصولات دریافت نشد.');
        setProducts(Array.isArray(body.products)?body.products:[]);
      })
      .catch(reason=>{if(reason?.name!=='AbortError')setError(reason?.message||'بارگذاری ویترین ناموفق بود.')})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return()=>controller.abort();
  },[]);

  const openStoreCart=()=>{
    const slugs=Array.from(new Set(products.map(product=>product.store_slug).filter(Boolean)));
    const slug=slugs.find(candidate=>{try{return JSON.parse(localStorage.getItem('dokan_cart_'+candidate!)||'[]').length>0}catch{return false}})||slugs[0];
    if(slug)window.location.assign(`/store/${encodeURIComponent(slug)}?cart=1`);
  };

  const openProduct=(item:{public_id:string;store_slug?:string|null})=>{
    if(!item.store_slug||!item.public_id)return;
    const url=new URL(`/store/${encodeURIComponent(item.store_slug)}`,window.location.origin);
    url.searchParams.set('product',item.public_id);
    url.searchParams.set('from','home');
    window.location.assign(url.pathname+url.search);
  };

  return <main className="chsf-page chsf-catalog-page" dir="rtl">
    <div id="chsf-top"/>
    <ShopHeader theme={theme} action="close" showBack={false} onToggleTheme={()=>setTheme(value=>value==='light'?'dark':'light')}/>
    {loading?<div className="chsf-catalog-state" role="status"><DokanLoader compact/></div>
      :error?<div className="chsf-catalog-state" role="alert">{error}</div>
      :products.length?<StorefrontShowcase products={products} onProduct={openProduct} heading="ویترین همه‌ی محصولات" showStoreFilter searchAtTop onlyAvailableByDefault stateStorageKey="dokan-home-state"/>
      :<div className="chsf-catalog-state">هنوز محصولی برای نمایش وجود ندارد.</div>}
    <StorefrontBottomNav theme={theme} onCart={openStoreCart} onProfile={openCustomerProfileMenu} onToggleTheme={()=>setTheme(value=>value==='light'?'dark':'light')} homeActive/>
  </main>;
}
