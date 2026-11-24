import {useEffect, useMemo, useRef, useState, type ReactNode, type ChangeEvent} from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, CircleHelp, Clock3, Globe2, Scale,
  Heart, Instagram, MapPin, Menu, Moon, Phone, Search,
  Send, Share2, ShoppingBag, Star, Store, Sun,
  MessageCircle, Navigation, Image as ImageIcon, Check, SlidersHorizontal, Tag, PackageX,
} from 'lucide-react';
import './storefront.css';
import './shop-landing.css';
import AccordItem from './AccordItem';
import TextEntries from './TextEntries';

/** Matching contact icons, balanced for the same visual size in the pill buttons. */
function DeskTelephoneIcon({size=21}:{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M8 19v-5c0-3 2-5 5-5h22c3 0 5 2 5 5v5c0 2-2 3-4 3h-5c-2 0-3-1-3-3v-3h-8v3c0 2-1 3-3 3h-5c-2 0-4-1-4-3Z"/>
    <path d="M16 22v4L10 38v3h28v-3l-6-12v-4"/>
    <circle cx="24" cy="32" r="5.5"/>
  </svg>;
}
function MobileContactIcon({size=21}:{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="12" y="4" width="24" height="40" rx="5"/>
    <path d="M20 9h8M18 15h12M18 20h12M21 39h6"/>
  </svg>;
}

type StoreInfo = {
  id: number;
  name: string;
  description?: string | null;
  tagline?: string | null;
  has_logo?: boolean;
  has_cover?: boolean;
  phone_landline_1?: string | null;
  phone_landline_2?: string | null;
  phone_mobile_1?: string | null;
  phone_mobile_2?: string | null;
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
};
type Rule = {id: number;title: string;description: string};
type Faq = {id: number;question: string;answer: string};
type Props = {
  data: {store: StoreInfo;products: StoreItem[];rules?: Rule[];faqs?: Faq[]};
  onProduct: (item: StoreItem) => void;
  onCart?: () => void;
};

const weekdays: Array<[string,string]> = [
  ['sat','شنبه'],['sun','یکشنبه'],['mon','دوشنبه'],['tue','سه‌شنبه'],
  ['wed','چهارشنبه'],['thu','پنجشنبه'],['fri','جمعه'],
];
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
const validCoordinate = (value: unknown, limit: number) => value !== '' && value !== null && value !== undefined &&
  Number.isFinite(Number(value)) && Math.abs(Number(value)) <= limit;
function ShopIconButton({children,label,onClick,disabled=false}: {children: ReactNode; label: string; onClick?: ()=>void;disabled?:boolean}) {
  return <button className="chsf-icon" aria-label={label} title={label} type="button" disabled={disabled} onClick={onClick}>{children}</button>;
}
function Badge({children,disabled=false,as='span',href}: {children:ReactNode;disabled?:boolean;as?:'span'|'a';href?:string}) {
  return as==='a' && href && !disabled
    ? <a className="chsf-badge" href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    : <span className={'chsf-badge'+(disabled?' chsf-disabled':'')} aria-disabled={disabled||undefined}>{children}</span>;
}

function ProductImage({item,onOpen,onShare,isFavorite,onFavorite}: {item:StoreItem;onOpen:()=>void;onShare:()=>void;isFavorite:boolean;onFavorite:()=>void}) {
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
      {count>0 && !imageFailed ? <img onError={()=>setImageFailed(true)} src={`/api/public/products/${item.id}/image${index?`?index=${index}`:''}`} loading="lazy" decoding="async" alt={`${item.name}، تصویر ${persian(index+1)}`}/> :
        <span className="chsf-no-image"><ImageIcon size={22}/> تصویر محصول ثبت نشده</span>}
    </button>
    {unavailable && <><div className="chsf-stock-overlay" aria-hidden="true"/><span className="chsf-stock-badge"><PackageX size={15}/> ناموجود</span></>}
    <div className="chsf-product-image-top">
      <div className="chsf-product-actions">
        <ShopIconButton label="اشتراک‌گذاری محصول" onClick={onShare}><Share2/></ShopIconButton>
        <ShopIconButton label={isFavorite?"حذف از علاقه‌مندی":"افزودن به علاقه‌مندی"} onClick={onFavorite}><Heart className={isFavorite?"chsf-heart-active":""} fill={isFavorite?"currentColor":"none"}/></ShopIconButton>
      </div>

    </div>
    {count>1&&<div className="chsf-gallery-controls" dir="ltr"><div className="chsf-gallery-dots" aria-label="تصاویر محصول">{Array.from({length:Math.min(count,5)},(_,i)=>{const start=Math.max(0,Math.min(index-2,count-5));const actual=count<=5?i:start+i;return <button key={actual} type="button" className={'chsf-gallery-dot'+(index===actual?' active':'')} aria-label={`تصویر ${persian(actual+1)} از ${persian(count)}`} aria-pressed={index===actual} onClick={()=>changeImage(actual)}/>})}</div><button className="chsf-image-next" type="button" aria-label="تصویر بعدی" onClick={()=>changeImage((index+1)%count)}><ArrowLeft size={16}/></button></div>}
  </div>;
}

export default function StorefrontLanding({data,onProduct,onCart}:Props) {
  const {store,products} = data;
  const [theme,setTheme] = useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');
  const [section,setSection] = useState<'physical'|'rules'|'faqs'|null>(null);
  const [query,setQuery] = useState('');
  const [sort,setSort] = useState('default');
  const [category,setCategory] = useState('all');
  const [onlyAvailable,setOnlyAvailable] = useState(false);
  const [onlyDiscounted,setOnlyDiscounted] = useState(false);
  const [minPrice,setMinPrice] = useState('');
  const [maxPrice,setMaxPrice] = useState('');
  const [filterOpen,setFilterOpen] = useState(false);
  const [openSelect,setOpenSelect] = useState<'sort'|'category'|null>(null);
  const [favorites,setFavorites] = useState<number[]>([]);
  const [notice,setNotice] = useState('');
  const [coverFailed,setCoverFailed] = useState(false);
  useEffect(()=>{
    const previous = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
    return ()=>{document.documentElement.dataset.theme=previous;};
  },[theme]);

  const hasLocation = validCoordinate(store.latitude,90) && validCoordinate(store.longitude,180);
  const hasPhysical = !!store.physical_address?.trim() || hasLocation || weekdays.some(([id])=>!!store.working_hours?.[id]);
  const rules = (data.rules ?? []).filter(r=>r.title?.trim() && r.description?.trim());
  const faqs = (data.faqs ?? []).filter(f=>f.question?.trim() && f.answer?.trim());
  const phones = [
    {label:'تماس با فروشگاه',kind:'landline',value:store.phone_landline_1},
    {label:'تماس با فروشگاه',kind:'landline',value:store.phone_landline_2},
    {label:'تماس با فروشگاه',kind:'mobile',value:store.phone_mobile_1},
    {label:'تماس با فروشگاه',kind:'mobile',value:store.phone_mobile_2},
  ].map(p=>({...p,digits:String(p.value??'').replace(/[^\d+]/g,'')})).filter(p=>p.digits);
  const socials = [
    {name:'اینستاگرام',value:store.social_instagram,key:'instagram',Icon:Instagram},
    {name:'تلگرام',value:store.social_telegram,key:'telegram',Icon:Send},
    {name:'واتساپ',value:store.social_whatsapp,key:'whatsapp',Icon:MessageCircle},
    {name:'روبیکا',value:store.social_rubika,key:'rubika',Icon:Send},
    {name:'بله',value:store.social_bale,key:'bale',Icon:MessageCircle},
    {name:'ایتا',value:store.social_eitaa,key:'eitaa',Icon:Send},
    {name:'وب‌سایت',value:null,key:'website',Icon:Globe2},
  ];
  const categories = useMemo(()=>Array.from(new Set(products.map(p=>String(p.tag || p.category || '').trim()).filter(Boolean))),[products]);
  const hasDiscount = (p:StoreItem)=>Number(p.discount_percent||0)>0 || (Number(p.original_price||0)>Number(p.min_sale_price??p.sale_price??0));
  const normalizedPrice = (value:string)=>Number(value.replace(/[۰-۹٠-٩]/g,ch=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)>=0?'۰۱۲۳۴۵۶۷۸۹'.indexOf(ch):'٠١٢٣٤٥٦٧٨٩'.indexOf(ch))).replace(/[^0-9]/g,''));
  const filtered = useMemo(()=>products.filter(item=>{
    const rawPrice=item.min_sale_price??item.sale_price;
    const price=Number(rawPrice);
    const hasPrice=rawPrice!==null && rawPrice!==undefined && Number.isFinite(price);
    const minimum=normalizedPrice(minPrice), maximum=normalizedPrice(maxPrice);
    return String(item.name||'').toLocaleLowerCase('fa').includes(query.trim().toLocaleLowerCase('fa'))
      && (!onlyAvailable || item.stock===undefined || Number(item.stock)>0)
      && (!onlyDiscounted || hasDiscount(item))
      && (category==='all' || String(item.tag||item.category||'').trim()===category)
      && ((!minPrice && !maxPrice) || (hasPrice && (!minPrice || price>=minimum) && (!maxPrice || price<=maximum)));
  }).sort((a,b)=>{
    if(sort==='cheap')return Number(a.min_sale_price??a.sale_price??0)-Number(b.min_sale_price??b.sale_price??0);
    if(sort==='expensive')return Number(b.min_sale_price??b.sale_price??0)-Number(a.min_sale_price??a.sale_price??0);
    if(sort==='newest')return b.id-a.id;
    if(sort==='bestselling')return Number(b.sold_count??b.sales_count??0)-Number(a.sold_count??a.sales_count??0);
    return 0;
  }),[products,query,onlyAvailable,onlyDiscounted,category,minPrice,maxPrice,sort]);
  const coord = hasLocation?`${Number(store.latitude)},${Number(store.longitude)}`:'';
  const mapUrls = hasLocation? [
    {title:'نشان',url:`https://nshn.ir/?lat=${store.latitude}&lng=${store.longitude}`},
    {title:'بلد',url:`https://balad.ir/location?latitude=${store.latitude}&longitude=${store.longitude}`},
    {title:'گوگل مپ',url:`https://www.google.com/maps/dir/?api=1&destination=${coord}`},
    {title:'ویز',url:`https://waze.com/ul?ll=${coord}&navigate=yes`},
  ]:[];
  const mapEmbed = hasLocation ? `https://www.openstreetmap.org/export/embed.html?bbox=${Number(store.longitude)-0.006}%2C${Number(store.latitude)-0.004}%2C${Number(store.longitude)+0.006}%2C${Number(store.latitude)+0.004}&layer=mapnik&marker=${coord}` : '';
  const copyOrShare = async(item:StoreItem)=>{
    const url=new URL(location.href);url.searchParams.set('product',String(item.public_id));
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
  const featuredProduct = products.find(item => Number(item.image_count) > 0);
  const intro = store.tagline?.trim() || store.description?.trim();
  const shortcuts = categories.slice(0, 8).map(name => ({name, product: products.find(item =>
    String(item.tag || item.category || '').trim() === name && Number(item.image_count) > 0)}));
  const featured = products.filter(item => Number(item.image_count) > 0).slice(0, 8);
  const heroImage = store.has_cover && !coverFailed
    ? `/api/storefront/stores/${store.id}/cover?v=${store.id}`
    : featuredProduct && `/api/public/products/${featuredProduct.id}/image`;

  return <div className="chsf-page dokan-atelier" dir="rtl">
    <header className="atelier-header">
      <div className="atelier-header-inner">
        <a href="#chsf-top" className="atelier-brand">
          {store.has_logo ? <img src={`/api/storefront/stores/${store.id}/logo`} alt=""/> : <Store size={22}/>}
          <span>{store.name}</span>
        </a>
        <label className="atelier-header-search">
          <Search size={18}/>
          <input aria-label="جست‌وجوی محصولات" placeholder="جست‌وجو در این فروشگاه" value={query}
            onChange={(event:ChangeEvent<HTMLInputElement>)=>setQuery(event.target.value)}
            onKeyDown={event=>{if(event.key==='Enter') document.getElementById('chsf-products')?.scrollIntoView()}}/>
        </label>
        <div className="atelier-actions">
          <button type="button" aria-label={theme==='light'?'حالت تاریک':'حالت روشن'} onClick={()=>setTheme(theme==='light'?'dark':'light')}>
            {theme==='light'?<Moon size={19}/>:<Sun size={19}/>}
          </button>
          <button type="button" className="atelier-bag" aria-label="سبد خرید" onClick={onCart}><ShoppingBag size={19}/><span>سبد خرید</span></button>
        </div>
      </div>
    </header>
    <main id="chsf-top" className="atelier-main">
      <section className={'atelier-hero'+(heroImage?' atelier-hero-has-image':'')} aria-labelledby="dokan-shop-name">
        {heroImage && <img key={heroImage} className="atelier-cover" src={heroImage} alt="" fetchPriority="high"
          onError={event => {
            if (store.has_cover && !coverFailed) setCoverFailed(true);
            else event.currentTarget.hidden = true;
          }}/>}
        <div className="atelier-hero-inner">
          <div className="atelier-story">
            <h1 id="dokan-shop-name">{store.name}</h1>
            {intro && <p>{intro}</p>}
            {products.length > 0 && <a className="atelier-cta" href="#chsf-products">دیدن محصولات <ArrowLeft size={18}/></a>}
          </div>
        </div>
      </section>
      {(shortcuts.length > 0 || featured.length > 0) && <section className="atelier-discovery" aria-label={shortcuts.length?'دسته‌بندی محصولات':'میان‌بر محصولات'}>
        <h2>{shortcuts.length?'دسته‌بندی‌ها':'از ویترین انتخاب کنید'}</h2>
        <div className="atelier-shortcuts">
          {shortcuts.length ? shortcuts.map(({name,product})=><button key={name} type="button" aria-pressed={category===name}
            onClick={()=>{setCategory(category===name?'all':name);document.getElementById('chsf-products')?.scrollIntoView()}}>
            <span className="atelier-shortcut-image">{product
              ? <img src={`/api/public/products/${product.id}/image`} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true}}/>
              : <Tag size={24}/>}</span><span>{name}</span>
          </button>) : featured.map(item=><button key={item.id} type="button" onClick={()=>onProduct(item)}>
            <span className="atelier-shortcut-image"><img src={`/api/public/products/${item.id}/image`} alt="" loading="lazy" onError={event=>{event.currentTarget.hidden=true}}/></span>
            <span>{item.name}</span>
          </button>)}
        </div>
      </section>}
      <section className="atelier-catalog" id="chsf-products">
        <div className="atelier-heading">
          <h2>ویترین محصولات</h2>
          <span aria-live="polite">{persian(filtered.length)} محصول</span>
        </div>
        {categories.length > 0 && <div className="atelier-categories" aria-label="دسته‌بندی محصولات">
          <button type="button" aria-pressed={category==='all'} onClick={()=>setCategory('all')}>همه</button>
          {categories.map(name=><button key={name} type="button" aria-pressed={category===name} onClick={()=>setCategory(name)}>{name}</button>)}
        </div>}
        <div className="chsf-product-tools">
          {products.some(hasDiscount) && <button type="button" className="atelier-offers" aria-pressed={onlyDiscounted} onClick={()=>setOnlyDiscounted(!onlyDiscounted)}>
            <Tag size={16}/> تخفیف‌دارها
          </button>}

          <button type="button" className="chsf-filter-open" aria-expanded={filterOpen} onClick={()=>setFilterOpen(x=>!x)}><SlidersHorizontal size={17}/> فیلترها <ChevronDown size={16}/></button>
        </div>
        {filterOpen && <div className="chsf-filter-panel">
          <div className="chsf-filter-select-wrap"><button type="button" className="chsf-filter-select" onClick={()=>setOpenSelect(x=>x==='sort'?null:'sort')} aria-expanded={openSelect==='sort'}><span>مرتب‌سازی</span><span>{({default:'پیش‌فرض',newest:'جدیدترین',cheap:'ارزان‌ترین',expensive:'گران‌ترین',bestselling:'پرفروش‌ترین'} as Record<string,string>)[sort]} <ChevronDown size={17}/></span></button>
          {openSelect==='sort'&&<div className="chsf-filter-options">{[['default','پیش‌فرض'],['newest','جدیدترین'],['cheap','ارزان‌ترین'],['expensive','گران‌ترین'],['bestselling','پرفروش‌ترین']].map(([key,label])=><button type="button" key={key} className={sort===key?'selected':''} onClick={()=>{setSort(key);setOpenSelect(null)}}>{label}{sort===key&&<Check size={17}/>}</button>)}</div>}</div>
          <div className="chsf-price-label">قیمت <span>تومان</span></div><div className="chsf-price-fields"><input type="text" dir="ltr" style={{textAlign:"right",unicodeBidi:"isolate"}} inputMode="numeric" maxLength={12} placeholder="حداقل" aria-label="حداقل قیمت" value={minPrice} onChange={e=>setMinPrice(e.target.value.replace(/[^0-9۰-۹٠-٩]/g,'').slice(0,12))}/><span>تا</span><input type="text" dir="ltr" style={{textAlign:"right",unicodeBidi:"isolate"}} inputMode="numeric" maxLength={12} placeholder="حداکثر" aria-label="حداکثر قیمت" value={maxPrice} onChange={e=>setMaxPrice(e.target.value.replace(/[^0-9۰-۹٠-٩]/g,'').slice(0,12))}/></div>
          {categories.length>0&&<div className="chsf-filter-select-wrap"><button type="button" className="chsf-filter-select" onClick={()=>setOpenSelect(x=>x==='category'?null:'category')} aria-expanded={openSelect==='category'}><span><Tag size={16}/> دسته‌بندی</span><span>{category==='all'?'همه دسته‌ها':category} <ChevronDown size={17}/></span></button>{openSelect==='category'&&<div className="chsf-filter-options">{[['all','همه دسته‌ها'],...categories.map(c=>[c,c])].map(([key,label])=><button type="button" key={key} className={category===key?'selected':''} onClick={()=>{setCategory(key);setOpenSelect(null)}}>{label}{category===key&&<Check size={17}/>}</button>)}</div>}</div>}
          <label className="chsf-toggle-row"><span>فقط موجودها</span><input type="checkbox" checked={onlyAvailable} onChange={e=>setOnlyAvailable(e.target.checked)}/><span className="chsf-toggle-track" aria-hidden="true"/></label>
          <label className="chsf-toggle-row"><span>فقط تخفیف‌دارها</span><input type="checkbox" checked={onlyDiscounted} onChange={e=>setOnlyDiscounted(e.target.checked)}/><span className="chsf-toggle-track" aria-hidden="true"/></label>
          <button type="button" className="chsf-clear-filters" onClick={()=>{setSort('default');setMinPrice('');setMaxPrice('');setCategory('all');setOnlyAvailable(false);setOnlyDiscounted(false);setQuery('');setOpenSelect(null)}}>پاکسازی فیلترها</button>
        </div>}
        <div className="atelier-grid">
          {filtered.map(item => {
            const price = item.min_sale_price ?? item.sale_price;
            const originalPrice = Number(item.original_price);
            return <article className="atelier-card" key={item.id}>
              <ProductImage
                item={item}
                onOpen={() => onProduct(item)}
                onShare={() => void copyOrShare(item)}
                isFavorite={favorites.includes(item.id)}
                onFavorite={() => setFavorites(old => old.includes(item.id)
                  ? old.filter(id => id !== item.id)
                  : [...old, item.id])}
              />
              <button className="atelier-card-details" type="button" onClick={() => onProduct(item)}>
                <strong>{item.name}</strong>
                {price != null && <span className="atelier-price">
                  {originalPrice > Number(price) && <del>{persian(originalPrice)}</del>}
                  <span>{persian(Number(price))} <small>تومان</small></span>
                </span>}
              </button>
            </article>;
          })}
        </div>
        {!filtered.length&&<div className="chsf-empty">{'محصول مورد نظر پیدا نشد!'}</div>}
      </section>
      <section className="atelier-details" id="atelier-details" aria-labelledby="atelier-details-title">
        <h2 id="atelier-details-title">اطلاعات فروشگاه</h2>
      <div className="chsf-accordions">
        {<AccordItem icon={Store} title="درباره فروشگاه" expanded={true} toggle={()=>{}} disabled={false} content={<div className="chsf-about-content">
          
          <p>{store.description?.trim()||'درباره فروشگاه اطلاعاتی ثبت نشده است.'}</p>
        </div>}/>}
        {hasPhysical && <AccordItem icon={MapPin} title="فروشگاه حضوری" expanded={section==='physical'} toggle={()=>setSection(x=>x==='physical'?null:'physical')} disabled={!hasPhysical} content={<div className="chsf-physical">
          <div className="chsf-map-column">{hasLocation && <div className="chsf-map"><iframe title="نقشه فروشگاه" src={mapEmbed} loading="lazy" referrerPolicy="no-referrer"/></div>}
          {store.physical_address&&<p className="chsf-address"><MapPin size={15}/>{store.physical_address}</p>}
          <div className="chsf-map-links">{mapUrls.map(({title,url})=><a key={title} href={url} target="_blank" rel="noopener noreferrer" className="chsf-badge"><MapPin size={19}/>{title}</a>)}</div>
          </div>
          <div className="chsf-hours" aria-label="ساعات کاری">{weekdays.filter(([key])=>!!store.working_hours?.[key]).map(([key,label])=>{
            const h=store.working_hours?.[key];
            return <span key={key} className={'chsf-hours-pill'+(!h?' chsf-disabled':'')}><Clock3 size={17}/><span>{label}</span><span className="chsf-hours-value">{!h?'ثبت نشده':h.closed?'تعطیل':(h.from&&h.to?`${h.from} تا ${h.to}`:'نامشخص')}</span></span>;
          })}</div>
        </div>}/>}
        {!!rules.length && <AccordItem icon={Scale} title="قوانین فروشگاه" expanded={section==='rules'} toggle={()=>setSection(x=>x==='rules'?null:'rules')} disabled={!rules.length} content={<TextEntries icon={Scale} entries={rules.map(r=>({id:r.id,title:r.title,body:r.description}))}/>}/>}
        {!!faqs.length && <AccordItem title="سؤالات متداول" expanded={section==='faqs'} toggle={()=>setSection(x=>x==='faqs'?null:'faqs')} disabled={!faqs.length} content={<TextEntries entries={faqs.map(f=>({id:f.id,title:f.question,body:f.answer}))}/>}/>}
      </div>
      {!!phones.length && <div className="chsf-phones chsf-external-phones">{phones.map(({label,kind,digits},index)=><a className="chsf-call" key={`${label}-${digits}-${index}`} href={`tel:${digits}`} aria-label={`${label}، ${kind==='landline'?'تلفن ثابت':'تلفن همراه'}، ${digits}`} title={`${kind==='landline'?'تلفن ثابت':'تلفن همراه'}: ${digits}`}>{kind==='landline'?<DeskTelephoneIcon size={21}/>:<MobileContactIcon size={21}/>}<span>{label}</span></a>)}</div>}
      {socials.some(({value,key})=>Boolean(safeExternalUrl(value,key))) && <section className="chsf-contact-social" aria-label="ارتباط با فروشگاه">
        <div className="chsf-socials">{socials.filter(({value,key})=>Boolean(safeExternalUrl(value,key))).map(({key,name,value,Icon})=>{
          const href=safeExternalUrl(value,key);
          return href ? <a className="chsf-social" href={href} key={key} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}><Icon/></a>
            : <span className="chsf-social chsf-disabled" aria-label={`${name} ثبت نشده`} title={`${name} ثبت نشده`} key={key}><Icon/></span>;
        })}</div>
      </section>}
      </section>
      {notice&&<div className="chsf-toast" role="status" onClick={()=>setNotice('')}>{notice}</div>}
      <footer className="atelier-footer"><a href="/"><img src="/dokan.svg" alt="دکان"/></a><a href="#chsf-top">بازگشت به بالا <ChevronUp size={16}/></a></footer>
    </main>
  </div>;
}
