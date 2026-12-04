import {useEffect, useMemo, useRef, useState, type ReactNode, type ChangeEvent} from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, CircleHelp, Headset, X, Scale,
  Heart, Instagram, Menu, Moon, Search,
  Send, Share2, ShoppingBag, Star, Store, Sun, ArrowUpRight,
  MessageCircle, Navigation, Image as ImageIcon, Check, SlidersHorizontal, PackageX, Flame, UserRound,
} from 'lucide-react';
import './storefront.css';
import AccordItem from './AccordItem';
import TextEntries from './TextEntries';

function DeskTelephoneIcon({size=21}:{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 800 800" fill="none" stroke="currentColor" strokeWidth="58" strokeMiterlimit="10" aria-hidden="true" focusable="false">
    <path d="M334.59 177.21l21.63 38.76c19.52 34.98 11.69 80.87-19.06 111.62h0s-37.29 37.3 30.33 104.92c67.6 67.6 104.9 30.35 104.92 30.33h0c30.75-30.75 76.64-38.59 111.62-19.06l38.76 21.63c52.83 29.48 59.06 103.56 12.63 149.99-27.9 27.9-62.08 49.61-99.86 51.04-63.6 2.41-171.62-13.68-279.97-122.04-108.35-108.35-124.45-216.37-122.04-279.97,1.43-37.78,23.14-71.96,51.04-99.86,46.43-46.43,120.51-40.19,149.99 12.63Z"/>
  </svg>;
}
function MobileContactIcon({size=21}:{size?:number}) {
  return <DeskTelephoneIcon size={size}/>;
}

type StoreInfo = {
  id: number;
  name: string;
  description?: string | null;
  tagline?: string | null;
  has_logo?: boolean;
  has_cover?: boolean;
  slug?: string | null;
  phone_landline_1?: string | null;
  phone_landline_2?: string | null;
  phone_mobile_2?: string | null;
  phone_mobile_1?: string | null;
  physical_address?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  working_hours?: Record<string,{closed?: boolean;from?: string;to?: string}> | null;
  social_instagram?: string | null;
  social_telegram?: string | null;
  social_whatsapp?: string | null;
  social_rubika?: string | null;
  social_bale?: string | null;
  social_eitaa?: string | null;
};
type StoreItem = {
  id: number;
  public_id: string;
  name: string;
  description?: string | null;
  stock?: number;
  min_sale_price?: number;
  max_sale_price?: number;
  sale_price?: number;
  avg_rating?: number | null;
  review_count?: number;
  image_count?: number;
  tag?: string | null;
  category?: string | null;
  discount_percent?: number | null;
  original_price?: number | null;
  sold_count?: number | null;
  sales_count?: number | null;
  store_name?: string | null;
  store_slug?: string | null;
};
type Rule = {id: number;title: string;description: string};
type Faq = {id: number;question: string;answer: string};
type Props = {
  productOpen?:boolean;
  data: {store: StoreInfo;products: StoreItem[];rules?: Rule[];faqs?: Faq[]};
  onProduct: (item: StoreItem) => void;
  onCart?: () => void;
};

const persian = (n: number) => n.toLocaleString('fa-IR');
const money = (n: number) => `${persian(n)} تومان`;
const priceLabel = (p: StoreItem) => {
  const min = Number(p.min_sale_price ?? p.sale_price ?? 0);
  const max = Number(p.max_sale_price ?? p.sale_price ?? 0);
  return min !== max ? `از ${money(min)}` : money(min);
};
// Never treat seller-supplied links as arbitrary href protocols.
function safeExternalUrl(raw: unknown, service: string): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (service === 'whatsapp' && /^\+?[\d\s()\-]+$/.test(value)) {
    const digits = value.replace(/\D/g,'');
    return digits ? `https://wa.me/${digits}` : null;
  }
  if (!value.includes('://') && !value.includes('/') && !value.includes('.')) {
    const name = value.replace(/^@/,'').trim();
    if (!/^[\w\-]{1,60}$/.test(name)) return null;
    if (service === 'instagram') return `https://instagram.com/${name}`;
    if (service === 'telegram') return `https://t.me/${name}`;
    if (service === 'eitaa') return `https://eitaa.com/${name}`;
    if (service === 'bale') return `https://ble.ir/${name}`;
    if (service === 'rubika') return `https://rubika.ir/${name}`;
  }
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
function ShopIconButton({children,label,onClick,disabled=false}: {children: ReactNode; label: string; onClick?: ()=>void;disabled?:boolean}) {
  return <button className="chsf-icon" aria-label={label} title={label} type="button" disabled={disabled} onClick={onClick}>{children}</button>;
}
function Badge({children,disabled=false,as='span',href}: {children:ReactNode;disabled?:boolean;as?:'span'|'a';href?:string}) {
  return as==='a' && href && !disabled
    ? <a className="chsf-badge" href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    : <span className={'chsf-badge'+(disabled?' chsf-disabled':'')} aria-disabled={disabled||undefined}>{children}</span>;
}

function ProductImage({item,onRatio,onOpen,onShare,isFavorite,onFavorite}: {item:StoreItem;onRatio:(ratio:number)=>void;onOpen:()=>void;onShare:()=>void;isFavorite:boolean;onFavorite:()=>void}) {
  const [index,setIndex] = useState(0);
  const [imageFailed,setImageFailed] = useState(false);
  const touchStart = useRef<{x:number;y:number}|null>(null);
  const swiped = useRef(false);
  const count = Math.min(10,Math.max(0,Math.floor(Number(item.image_count)||0)));
  const changeImage=(next:number)=>{setIndex(next);setImageFailed(false)};
  const onTouchStart=(e:React.TouchEvent)=>{const t=e.touches[0];touchStart.current={x:t.clientX,y:t.clientY};swiped.current=false};
  const onTouchEnd=(e:React.TouchEvent)=>{const t=e.changedTouches[0];const start=touchStart.current;touchStart.current=null;if(!start||count<2)return;const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.3){swiped.current=true;changeImage((index+(dx>0?-1:1)+count)%count)}};
  const unavailable = item.stock !== undefined && Number(item.stock) <= 0;
  return <div className={"chsf-product-image"+(unavailable?" chsf-out-of-stock":"")}>
    <button type="button" className="chsf-product-image-link" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onClick={()=>{if(swiped.current){swiped.current=false;return}onOpen()}} aria-label={`مشاهده ${item.name}`}>
      {count>0 && !imageFailed ? <img onLoad={e=>{const img=e.currentTarget;if(img.naturalWidth&&img.naturalHeight)onRatio(Math.round(img.naturalWidth/img.naturalHeight*1000)/1000)}} onError={()=>setImageFailed(true)} src={`/api/public/products/${item.id}/image${index?`?index=${index}`:''}`} loading="lazy" decoding="async" alt={`${item.name}، تصویر ${persian(index+1)}`}/> :
        <span className="chsf-no-image"><ImageIcon size={22}/> تصویر محصول ثبت نشده</span>}
    </button>
    {unavailable && <span className="chsf-stock-badge"><PackageX size={15}/> ناموجود</span>}
    <div className="chsf-product-image-top">
      <div className="chsf-product-actions">
        <ShopIconButton label="اشتراک‌گذاری محصول" onClick={onShare}><Share2/></ShopIconButton>
        <ShopIconButton label={isFavorite?"حذف از علاقه‌مندی":"افزودن به علاقه‌مندی"} onClick={onFavorite}><Heart className={isFavorite?"chsf-heart-active":""} fill={isFavorite?"currentColor":"none"}/></ShopIconButton>
      </div>

    </div>
    {count>1&&<div className="chsf-gallery-controls" dir="ltr"><div className="chsf-gallery-dots" aria-label="تصاویر محصول">{Array.from({length:Math.min(count,5)},(_,i)=>{const start=Math.max(0,Math.min(index-2,count-5));const actual=count<=5?i:start+i;return <button key={actual} type="button" className={'chsf-gallery-dot'+(index===actual?' active':'')} aria-label={`تصویر ${persian(actual+1)} از ${persian(count)}`} aria-pressed={index===actual} onClick={()=>changeImage(actual)}/>})}</div><button className="chsf-image-next" type="button" aria-label="تصویر بعدی" onClick={()=>changeImage((index+1)%count)}><ArrowLeft size={16}/></button></div>}
  </div>;
}

export default function StorefrontLanding({data,onProduct,onCart,productOpen}:Props) {
  const {store,products} = data;
  const ratedProducts=products.filter(item=>Number(item.review_count)>0&&Number(item.avg_rating)>0);
  const storeRatingCount=ratedProducts.reduce((sum,item)=>sum+Number(item.review_count),0);
  const storeRating=storeRatingCount?ratedProducts.reduce((sum,item)=>sum+Number(item.avg_rating)*Number(item.review_count),0)/storeRatingCount:0;
  const [theme,setTheme] = useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');
  const [menuOpen,setMenuOpen] = useState(false);
  const [supportOpen,setSupportOpen] = useState(false);
  const [section,setSection] = useState<'rules'|'faqs'|null>(null);
  const [coverFailed,setCoverFailed] = useState(false);
  useEffect(()=>{
    if(store.slug)sessionStorage.setItem('dokan_catalog_origin_store',String(store.slug));
  },[store.slug]);
  useEffect(()=>{
    const previous = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
    return ()=>{document.documentElement.dataset.theme=previous;};
  },[theme]);

  const rules = (data.rules ?? []).filter(r=>r.title?.trim() && r.description?.trim());
  const faqs = (data.faqs ?? []).filter(f=>f.question?.trim() && f.answer?.trim());
  const phones = [
    {label:'تلفن ثابت',kind:'landline',value:store.phone_landline_1},
    {label:'تلفن همراه',kind:'mobile',value:store.phone_mobile_1},
    {label:'تلفن ثابت دوم',kind:'landline',value:store.phone_landline_2},
    {label:'تلفن همراه دوم',kind:'mobile',value:store.phone_mobile_2},
  ].map(p=>({...p,digits:String(p.value??'').replace(/[^\d+]/g,'')})).filter(p=>p.digits);
  const socials = [
    {name:'اینستاگرام',value:store.social_instagram,key:'instagram',Icon:Instagram},
    {name:'تلگرام',value:store.social_telegram,key:'telegram',Icon:Send},
    {name:'واتساپ',value:store.social_whatsapp,key:'whatsapp',Icon:MessageCircle},
    {name:'روبیکا',value:store.social_rubika,key:'rubika',Icon:Send},
    {name:'بله',value:store.social_bale,key:'bale',Icon:MessageCircle},
    {name:'ایتا',value:store.social_eitaa,key:'eitaa',Icon:Send},
  ];
  const hasCover = store.has_cover && !coverFailed;
  const endMarker=useRef<HTMLSpanElement>(null);
  const [atBottom,setAtBottom]=useState(false);
  useEffect(()=>{
    if(productOpen||!endMarker.current)return;
    const observer=new IntersectionObserver(([entry])=>setAtBottom(entry.isIntersecting),{rootMargin:'0px 0px 3px 0px'});
    observer.observe(endMarker.current);
    return ()=>observer.disconnect();
  },[productOpen]);
  if(productOpen)return null;
  return <div className="chsf-page chsf-store-view" data-at-bottom={atBottom} dir="rtl">
    <main id="chsf-top" className="chsf-layout">
      <div className={hasCover ? "chsf-cover" : "chsf-cover chsf-cover-blank"} aria-hidden={hasCover ? undefined : true}>
        {hasCover
          ? <img onError={()=>setCoverFailed(true)} src={`/api/storefront/stores/${store.id}/cover?v=${store.id}`} alt={`کاور ${store.name}`} className="chsf-cover-img"/>
          : <div className="chsf-cover-empty" aria-hidden="true"><ImageIcon size={25}/></div>}
      </div>
      <section className={'chsf-identity'+(!hasCover?' chsf-no-cover':'')} id="chsf-profile" aria-label="هویت فروشگاه">
        <div className={'chsf-avatar'+(!store.has_logo?' chsf-avatar-empty':'')}>
          {store.has_logo ? <img src={`/api/storefront/stores/${store.id}/logo`} alt={`لوگوی ${store.name}`}/> : <Store size={28}/>}
        </div>
      </section>
      <div className="chsf-store-badges" aria-label="نام و امتیاز فروشگاه">
        <span className="chsf-cover-name"><Store size={16}/>{store.name}</span>
        <span className="chsf-cover-rating"><Star size={16}/>{storeRating>0?storeRating.toLocaleString('fa-IR',{maximumFractionDigits:1}):'هنوز امتیازی ثبت نشده'}</span>
      </div>
      <div className="chsf-accordions">
        {<AccordItem icon={Store} title="درباره فروشگاه" expanded={true} toggle={()=>{}} disabled={false} content={<div className="chsf-about-content">
          
          {store.tagline?.trim() && <p>{store.tagline}</p>}
          <p>{store.description?.trim()||'درباره فروشگاه اطلاعاتی ثبت نشده است.'}</p>
        </div>}/>}
        {!!rules.length && <AccordItem icon={Scale} title="قوانین فروشگاه" expanded={section==='rules'} toggle={()=>setSection(x=>x==='rules'?null:'rules')} disabled={!rules.length} content={<TextEntries icon={Scale} entries={rules.map(r=>({id:r.id,title:r.title,body:r.description}))}/>}/>}
        {!!faqs.length && <AccordItem title="سؤالات متداول" expanded={section==='faqs'} toggle={()=>setSection(x=>x==='faqs'?null:'faqs')} disabled={!faqs.length} content={<TextEntries entries={faqs.map(f=>({id:f.id,title:f.question,body:f.answer}))}/>}/>}
      </div>
      <StorefrontShowcase products={products} onProduct={onProduct}/>
      <StorefrontBottomNav theme={theme} onCart={onCart} homeActive
        onProfile={()=>document.getElementById('chsf-profile')?.scrollIntoView({behavior:'smooth',block:'center'})}
        onToggleTheme={()=>setTheme(value=>value==='light'?'dark':'light')}/>

    </main>
    <div className="chsf-support" onKeyDown={event=>{if(event.key==='Escape'&&supportOpen){setSupportOpen(false);document.getElementById('chsf-support-button')?.focus();}}}>
        {supportOpen && <section className="chsf-support-panel" id="chsf-support-panel" aria-label="راه‌های ارتباط با پشتیبانی فروشگاه">
          <strong>ارتباط با پشتیبانی فروشگاه</strong>
          {phones.map(({label,kind,digits})=><a key={label} href={`tel:${digits}`}>{kind==='landline'?<DeskTelephoneIcon/>:<MobileContactIcon/>}<span>{label}</span></a>)}
          {socials.map(({key,name,value,Icon})=>{
            const href=safeExternalUrl(value,key);
            return href && <a key={key} href={href} target="_blank" rel="noopener noreferrer"><Icon size={19}/><span>{name}</span></a>;
          })}
          {!phones.length && !socials.some(({value,key})=>safeExternalUrl(value,key)) && <p>راه ارتباطی ثبت نشده است.</p>}
        </section>}
        <button id="chsf-support-button" type="button" className="chsf-support-button chsf-appearance-button" title="ارتباط با پشتیبانی فروشگاه" aria-label={supportOpen?'بستن راه‌های ارتباط با پشتیبانی فروشگاه':'ارتباط با پشتیبانی فروشگاه'} aria-expanded={supportOpen} aria-controls={supportOpen?'chsf-support-panel':undefined} onClick={()=>setSupportOpen(open=>!open)}>
          {supportOpen?<X size={22}/>:<Headset size={22}/>}
        </button>
      </div>
    <span ref={endMarker} className="chsf-store-end" aria-hidden="true"/>
  </div>;
}

export function StorefrontShowcase({products,onProduct,heading='محصولات فروشگاه',showStoreFilter=false,searchAtTop=false,onlyAvailableByDefault=false,stateStorageKey}:{
  products:StoreItem[];
  onProduct:Props['onProduct'];
  heading?:string;
  showStoreFilter?:boolean;
  searchAtTop?:boolean;
  onlyAvailableByDefault?:boolean;
  stateStorageKey?:string;
}){
  const restoredState=useMemo(()=>{
    if(!stateStorageKey)return null;
    try{return JSON.parse(sessionStorage.getItem(stateStorageKey)||'null')}catch{return null}
  },[stateStorageKey]);
  const [query,setQuery] = useState(()=>String(restoredState?.query||''));
  const [sort,setSort] = useState(()=>String(restoredState?.sort||'default'));
  const [storeFilter,setStoreFilter] = useState(()=>String(restoredState?.storeFilter||'all'));
  const [onlyAvailable,setOnlyAvailable] = useState(()=>typeof restoredState?.onlyAvailable==='boolean'?restoredState.onlyAvailable:onlyAvailableByDefault);
  const [minPrice,setMinPrice] = useState(()=>String(restoredState?.minPrice||''));
  const [maxPrice,setMaxPrice] = useState(()=>String(restoredState?.maxPrice||''));
  const [filterOpen,setFilterOpen] = useState(()=>Boolean(restoredState?.filterOpen));
  useEffect(()=>{
    if(!stateStorageKey||!restoredState||!Number.isFinite(Number(restoredState.scrollY)))return;
    const frame=requestAnimationFrame(()=>window.scrollTo(0,Number(restoredState.scrollY)));
    sessionStorage.removeItem(stateStorageKey);
    return()=>cancelAnimationFrame(frame);
  },[stateStorageKey,restoredState]);
  const openShowcaseProduct=(item:StoreItem)=>{
    if(stateStorageKey)sessionStorage.setItem(stateStorageKey,JSON.stringify({query,sort,storeFilter,onlyAvailable,minPrice,maxPrice,filterOpen,scrollY:window.scrollY}));
    onProduct(item);
  };
  const productToolsRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    const toolbar=productToolsRef.current;
    if(!toolbar)return;
    if(filterOpen){
      toolbar.style.removeProperty('border-bottom');
      toolbar.style.removeProperty('border-block-end');
    }else{
      toolbar.style.setProperty('border-bottom','none','important');
      toolbar.style.setProperty('border-block-end','none','important');
      toolbar.style.setProperty('box-shadow','none','important');
    }
  },[filterOpen]);
  const [imageRatios,setImageRatios] = useState<Record<number,number>>({});
  const [openSelect,setOpenSelect] = useState<'sort'|'store'|null>(null);
  const [favorites,setFavorites] = useState<number[]>([]);
  const [notice,setNotice] = useState('');
  const stores = useMemo(()=>Array.from(new Map(products.filter(p=>p.store_slug).map(p=>[String(p.store_slug),{slug:String(p.store_slug),name:String(p.store_name||p.store_slug)}] as const)).values()),[products]);
  const storeRatings = useMemo(()=>{
    const totals=new Map<string,{total:number;count:number}>();
    products.forEach(product=>{
      const count=Number(product.review_count)||0, rating=Number(product.avg_rating)||0;
      if(!product.store_slug||count<=0||rating<=0)return;
      const current=totals.get(String(product.store_slug))||{total:0,count:0};
      current.total+=rating*count;current.count+=count;totals.set(String(product.store_slug),current);
    });
    return new Map(Array.from(totals,([slug,value])=>[slug,value.total/value.count] as const));
  },[products]);
  const normalizedPrice = (value:string)=>Number(value.replace(/[۰-۹٠-٩]/g,ch=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)>=0?'۰۱۲۳۴۵۶۷۸۹'.indexOf(ch):'٠١٢٣٤٥٦٧٨٩'.indexOf(ch))).replace(/[^0-9]/g,''));
  const filtered = useMemo(()=>products.filter(item=>{
    const rawPrice=item.min_sale_price??item.sale_price;
    const price=Number(rawPrice);
    const hasPrice=rawPrice!==null && rawPrice!==undefined && Number.isFinite(price);
    const minimum=normalizedPrice(minPrice), maximum=normalizedPrice(maxPrice);
    const needle=query.trim().toLocaleLowerCase('fa');
    const matchesName=String(item.name||'').toLocaleLowerCase('fa').includes(needle);
    const matchesStore=showStoreFilter&&String(item.store_name||'').toLocaleLowerCase('fa').includes(needle);
    return (!needle || matchesName || matchesStore)
      && (!showStoreFilter || storeFilter==='all' || String(item.store_slug||'')===storeFilter)
      && (!onlyAvailable || Number(item.stock)>0)
      && ((!minPrice && !maxPrice) || (hasPrice && (!minPrice || price>=minimum) && (!maxPrice || price<=maximum)));
  }).sort((a,b)=>{
    if(sort==='cheap')return Number(a.min_sale_price??a.sale_price??0)-Number(b.min_sale_price??b.sale_price??0);
    if(sort==='expensive')return Number(b.min_sale_price??b.sale_price??0)-Number(a.min_sale_price??a.sale_price??0);
    if(sort==='newest')return b.id-a.id;
    if(sort==='bestselling')return Number(b.sold_count??b.sales_count??0)-Number(a.sold_count??a.sales_count??0);
    return 0;
  }),[products,query,showStoreFilter,storeFilter,onlyAvailable,minPrice,maxPrice,sort]);
  const copyOrShare = async(item:StoreItem)=>{
    const url=showStoreFilter&&item.store_slug?new URL(`/store/${encodeURIComponent(item.store_slug)}`,location.origin):new URL(location.href);url.searchParams.set('product',String(item.public_id));
    try {
      if (navigator.share) await navigator.share({title:item.name,url:url.href});
      else {
        if(navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url.href);
        else {
          const field=document.createElement('textarea');field.value=url.href;field.style.position='fixed';field.style.opacity='0';
          document.body.appendChild(field);field.select();const copied=document.execCommand('copy');field.remove();
          if(!copied) throw new Error('copy failed');
        }
        setNotice('لینک محصول کپی شد.');
      }
    } catch(e:any) {if(e?.name!=='AbortError')setNotice('اشتراک‌گذاری در این مرورگر در دسترس نیست.');}
  };
  return <>
      <section className={'chsf-showcase'+(searchAtTop?' chsf-showcase-search-first':'')} id="chsf-products">
        <div className="chsf-section-title chsf-tab-bar"><h2 className="chsf-showcase-heading">{heading}</h2></div>
        <div ref={productToolsRef} className={'chsf-product-tools'+(filterOpen?' chsf-filters-open':' chsf-filters-closed')}>
          <label className="chsf-search"><Search size={17}/><input aria-label="جست‌وجوی محصولات" placeholder="جست‌وجو در محصولات" type="text" value={query} onChange={(e:ChangeEvent<HTMLInputElement>)=>setQuery(e.target.value)}/></label>

          <button type="button" className="chsf-filter-open" aria-expanded={filterOpen} onClick={()=>setFilterOpen(x=>!x)}><SlidersHorizontal size={17}/> فیلترها <ChevronDown size={16}/></button>
        </div>
        {filterOpen && <div className="chsf-filter-panel">
          <div className="chsf-filter-select-wrap"><button type="button" className="chsf-filter-select" onClick={()=>setOpenSelect(x=>x==='sort'?null:'sort')} aria-expanded={openSelect==='sort'}><span>مرتب‌سازی</span><span>{({default:'پیش‌فرض',newest:'جدیدترین',cheap:'ارزان‌ترین',expensive:'گران‌ترین',bestselling:'پرفروش‌ترین'} as Record<string,string>)[sort]} <ChevronDown size={17}/></span></button>
          {openSelect==='sort'&&<div className="chsf-filter-options">{[['default','پیش‌فرض'],['newest','جدیدترین'],['cheap','ارزان‌ترین'],['expensive','گران‌ترین'],['bestselling','پرفروش‌ترین']].map(([key,label])=><button type="button" key={key} className={sort===key?'selected':''} onClick={()=>{setSort(key);setOpenSelect(null)}}>{label}{sort===key&&<Check size={17}/>}</button>)}</div>}</div>
          <div className="chsf-price-fields"><input type="text" dir="ltr" style={{textAlign:"right",unicodeBidi:"isolate"}} inputMode="numeric" maxLength={12} placeholder="حداقل قیمت" aria-label="حداقل قیمت" value={minPrice} onChange={e=>setMinPrice(e.target.value.replace(/[^0-9۰-۹٠-٩]/g,'').slice(0,12))}/><input type="text" dir="ltr" style={{textAlign:"right",unicodeBidi:"isolate"}} inputMode="numeric" maxLength={12} placeholder="حداکثر قیمت" aria-label="حداکثر قیمت" value={maxPrice} onChange={e=>setMaxPrice(e.target.value.replace(/[^0-9۰-۹٠-٩]/g,'').slice(0,12))}/></div>
          {showStoreFilter&&stores.length>1&&<div className="chsf-filter-select-wrap"><button type="button" className="chsf-filter-select" onClick={()=>setOpenSelect(x=>x==='store'?null:'store')} aria-expanded={openSelect==='store'}><span><Store size={16}/> فروشگاه</span><span>{storeFilter==='all'?'همه فروشگاه‌ها':stores.find(store=>store.slug===storeFilter)?.name||'فروشگاه'} <ChevronDown size={17}/></span></button>{openSelect==='store'&&<div className="chsf-filter-options">{[['all','همه فروشگاه‌ها'],...stores.map(store=>[store.slug,store.name])].map(([key,label])=><button type="button" key={key} className={storeFilter===key?'selected':''} onClick={()=>{setStoreFilter(key);setOpenSelect(null)}}>{label}{storeFilter===key&&<Check size={17}/>}</button>)}</div>}</div>}
          <label className="chsf-toggle-row"><span>فقط موجودها</span><input type="checkbox" checked={onlyAvailable} onChange={e=>setOnlyAvailable(e.target.checked)}/><span className="chsf-toggle-track" aria-hidden="true"/></label>
          <button type="button" className="chsf-clear-filters" onClick={()=>{setSort('default');setMinPrice('');setMaxPrice('');setStoreFilter('all');setOnlyAvailable(false);setQuery('');setOpenSelect(null)}}>پاکسازی فیلترها</button>
        </div>}
        <div className="chsf-grid chsf-masonry-columns">{[0,1].map(column=><div className="chsf-grid-column" key={column}>{filtered.filter((item,index)=>{const heights=[0,0];for(let i=0;i<=index;i++){const ratio=imageRatios[filtered[i].id]||1;const target=heights[0]<=heights[1]?0:1; if(i===index)return target===column;heights[target]+=1/Math.max(.15,ratio)+.03;}return false;}).map(item=><article className="chsf-product" key={item.id}>
          <ProductImage item={item} onRatio={ratio=>setImageRatios(old=>old[item.id]===ratio?old:{...old,[item.id]:ratio})} onOpen={()=>openShowcaseProduct(item)} onShare={()=>void copyOrShare(item)} isFavorite={favorites.includes(item.id)} onFavorite={()=>setFavorites(old=>old.includes(item.id)?old.filter(id=>id!==item.id):[...old,item.id])}/>
          {showStoreFilter&&item.store_name&&item.store_slug&&<div className="chsf-product-store-footer"><a className="chsf-product-store-label" href={`/store/${encodeURIComponent(item.store_slug)}`} aria-label={`ورود به فروشگاه ${item.store_name}`}><span>{item.store_name}</span><ArrowUpRight size={14}/></a><span className="chsf-product-store-rating" aria-label="امتیاز فروشگاه"><Star size={13}/>{storeRatings.has(String(item.store_slug))?Number(storeRatings.get(String(item.store_slug))).toLocaleString('fa-IR',{maximumFractionDigits:1}):'بدون امتیاز'}</span></div>}
        </article>)}</div>)}</div>
        {!filtered.length&&<div className="chsf-empty"><Search size={20} aria-hidden="true"/><span>نتیجه‌ای پیدا نشد</span></div>}
      </section>
      {notice&&<div className="chsf-toast" role="status" onClick={()=>setNotice('')}>{notice}</div>}
  </>;
}

export function StorefrontBottomNav({theme,onCart,onHome,onProfile,onToggleTheme,homeActive=false,showCart=true} : {
  theme:'light'|'dark';
  onCart?:()=>void;
  onHome?:()=>void;
  onProfile:()=>void;
  onToggleTheme:()=>void;
  homeActive?:boolean;
  showCart?:boolean;
}){
  return <>
    <nav className={'chsf-bottom-nav'+(!showCart?' chsf-bottom-nav-no-cart':'')} aria-label="پیمایش فروشگاه">
      {showCart&&<button type="button" aria-label="سبد خرید" onClick={onCart}><ShoppingBag size={21}/></button>}
      {onHome?<button type="button" aria-label="خانه" onClick={onHome}><Flame size={22}/></button>:
        <a className={homeActive?'chsf-nav-home':undefined} href={homeActive?'/products':'#chsf-top'} aria-label={homeActive?'ویترین همه فروشگاه‌ها':'خانه'}><Flame size={22}/></a>}
      <button type="button" aria-label="پروفایل فروشگاه" onClick={onProfile}><UserRound size={21}/></button>
    </nav>
    <button className="chsf-appearance-button" type="button" aria-label={theme==='light'?'حالت تاریک':'حالت روشن'} onClick={onToggleTheme}>
      {theme==='light'?<Moon size={18}/>:<Sun size={18}/>}
    </button>
  </>;
}
