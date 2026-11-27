import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ShoppingBag,House,Store,Moon,Menu,Sun,Share2,Heart,ArrowRight,ArrowLeft,Check,X,Plus,Minus,ChevronDown,Star,Image as ImageIcon,MessageCircle,Package,MessageSquare,HelpCircle,ArrowUpRight,FileText,ListChecks,SlidersHorizontal,Scale,Truck,Clock3,Boxes,CircleHelp,Infinity as InfinityIcon} from 'lucide-react';
import './product-detail.css';
import StoreNameBadge from './StoreNameBadge';
import HorizontalPinterestGallery from './HorizontalPinterestGallery';
import AccordItem from './AccordItem';
import TextEntries from './TextEntries';
import StorefrontCommunity from './StorefrontCommunity';

type Props={data:any;store:any;storeRules?:any[];storeFaqs?:any[];imageCount?:number;variant:any;onVariant:(v:any)=>void;qty:number;onQty:(n:number)=>void;onBuy:()=>void;onClose:()=>void;onStoreClick:()=>void;onCart?:()=>void;reviews:ReactNode;questions:ReactNode;showcase?:ReactNode};
const money=(n:any)=>`${Number(n||0).toLocaleString('fa-IR')} تومان`;
export default function StorefrontProductDetail({data,store,storeRules=[],storeFaqs=[],imageCount:listingImageCount,variant,onVariant,qty,onQty,onBuy,onClose,onStoreClick,onCart,showcase}:Props){
 const product=data.product;
 const storeSlug=String(store?.slug||product?.store_slug||'').trim();
 const storeHref=storeSlug?`/store/${encodeURIComponent(storeSlug)}`:null;
 const [feedbackKind,setFeedbackKind]=useState<'reviews'|'questions'>('reviews');
 const feedbackRef=useRef<HTMLElement>(null);
 const openCommunity=(kind:'reviews'|'questions')=>{
  setFeedbackKind(kind);
  feedbackRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
 };
 const [infoExpanded,setInfoExpanded]=useState({rules:true,faqs:true});
 const [photo,setPhoto]=useState(0);
 const [spotlight,setSpotlight]=useState(false);
 const spotlightActive=useRef(false);
 const spotlightHistoryId=useRef<string|null>(null);
 const openSpotlight=()=>{
  if(spotlightActive.current)return;
  spotlightActive.current=true;
  const id=`chpd-zoom-${Date.now()}`;
  spotlightHistoryId.current=id;
  window.history.pushState({...window.history.state,__chpdSpotlight:id},'',window.location.href);
  setSpotlight(true);
 };
 const closeSpotlight=()=>{
  if(!spotlightActive.current)return;
  if(window.history.state?.__chpdSpotlight===spotlightHistoryId.current){window.history.back();}
  else{spotlightActive.current=false;spotlightHistoryId.current=null;setSpotlight(false)}
 };
 useEffect(()=>{
  const onPop=()=>{
   if(spotlightActive.current && window.history.state?.__chpdSpotlight!==spotlightHistoryId.current){
    spotlightActive.current=false;spotlightHistoryId.current=null;setSpotlight(false);
   }
  };
  window.addEventListener('popstate',onPop);
  return()=>{window.removeEventListener('popstate',onPop)};
 },[]);

 // The product is a fixed overlay: keep the underlying shop from scrolling.
 // Restore previous inline values exactly when leaving the product.
 useEffect(()=>{
  const body=document.body, html=document.documentElement;
  const oldBodyOverflow=body.style.overflow,oldHtmlOverflow=html.style.overflow;
  const oldBodyOverscroll=body.style.overscrollBehavior,oldHtmlOverscroll=html.style.overscrollBehavior;
  body.style.overflow='hidden';html.style.overflow='hidden';
  body.style.overscrollBehavior='none';html.style.overscrollBehavior='none';
  return()=>{body.style.overflow=oldBodyOverflow;html.style.overflow=oldHtmlOverflow;
   body.style.overscrollBehavior=oldBodyOverscroll;html.style.overscrollBehavior=oldHtmlOverscroll;};
 },[]);
 const [menuOpen,setMenuOpen]=useState(false);
 const touchStart=useRef<number|null>(null);
 const [trayVisible,setTrayVisible]=useState(true);
 const [zoom,setZoom]=useState(1);
 const [pan,setPan]=useState({x:0,y:0});
 const gesture=useRef<{x:number;y:number;distance:number;zoom:number;panX:number;panY:number}|null>(null);
 const lastTap=useRef(0);
 const zoomLive=useRef(1);
 const panLive=useRef({x:0,y:0});
 const updateZoom=(value:number)=>{zoomLive.current=value;setZoom(value)};
 const updatePan=(value:{x:number;y:number})=>{panLive.current=value;setPan(value)};
 const suppressClick=useRef(false);
 const choosePhoto=(i:number)=>{setPhoto(i);updateZoom(1);updatePan({x:0,y:0})};
 const touchDistance=(touches:TouchList)=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);

 const [liked,setLiked]=useState(false);
 const [notice,setNotice]=useState('');

 const copyProductLink=async()=>{const url=new URL(window.location.href);url.searchParams.set('product',String(product.public_id));try{if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(url.href);else{const el=document.createElement('textarea');el.value=url.href;el.style.position='fixed';el.style.opacity='0';document.body.appendChild(el);el.select();const ok=document.execCommand('copy');el.remove();if(!ok)throw new Error('copy failed')}setNotice('لینک محصول کپی شد.')}catch{setNotice('کپی لینک در این مرورگر امکان‌پذیر نیست.')}};
 const [step,setStep]=useState(0);
 const [chosen,setChosen]=useState<Record<string,string>>({});
 const [confirmed,setConfirmed]=useState<Record<string,string>>({});
 const [theme,setTheme]=useState<'light'|'dark'>(()=>(localStorage.getItem('sc_theme')||localStorage.getItem('chsf-theme'))==='dark'?'dark':'light');
 const trayRef=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{
  const sync=()=>setTheme((localStorage.getItem('sc_theme')||localStorage.getItem('chsf-theme'))==='dark'?'dark':'light');
  window.addEventListener('storage',sync);
  window.addEventListener('dokan-theme-change',sync);
  return()=>{window.removeEventListener('storage',sync);window.removeEventListener('dokan-theme-change',sync)};
 },[]);
 useEffect(()=>{
  if(!spotlight||!trayVisible)return;
  const container=trayRef.current;
  const target=container?.querySelector<HTMLElement>(`[data-photo-index="${photo}"]`);
  if(container&&target){const left=target.offsetLeft-(container.clientWidth-target.offsetWidth)/2;container.scrollTo({left,behavior:'instant'});}
 },[spotlight,trayVisible,photo]);
 const toggleTheme=()=>{const next=theme==='dark'?'light':'dark';setTheme(next);localStorage.setItem('sc_theme',next);localStorage.setItem('chsf-theme',next);document.documentElement.dataset.theme=next;window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:next}));setMenuOpen(false)};
 const groups=useMemo(()=>{const result=new Map<string,string[]>();for(const v of data.variants||[])for(const x of v.vals||[]){if(!result.has(x.option))result.set(x.option,[]);const vals=result.get(x.option)!;if(!vals.includes(x.value))vals.push(x.value)}return [...result.entries()].map(([name,values])=>({name,values}));},[data.variants]);
 const current=groups[step];
 const matching=(next:Record<string,string>)=>(data.variants||[]).filter((v:any)=>Object.entries(next).every(([name,value])=>(v.vals||[]).some((x:any)=>x.option===name&&x.value===value)));
 const select=(value:string)=>{if(!current)return;setChosen(c=>({...c,[current.name]:value}));};
 const confirm=()=>{if(!current||!chosen[current.name])return;const next={...confirmed,[current.name]:chosen[current.name]};setConfirmed(next);const available=matching(next).find((v:any)=>v.unlimited_stock||v.stock>0);if(step===groups.length-1){if(available)onVariant(available);}else setStep(x=>x+1);};
 const goBack=()=>{setStep(x=>Math.max(0,x-1));};
 const valid=variant&&(variant.unlimited_stock||variant.stock>0)&&(!groups.length||groups.every(g=>confirmed[g.name]));
 const shipping=(Array.isArray(data.shipping)?data.shipping:[]).filter((x:any)=>x?.is_active!==false&&String(x?.name||'').trim());
 const activeVariants=(data.variants||[]).filter((v:any)=>v?.is_active!==false);
 const unlimited=activeVariants.some((v:any)=>v.unlimited_stock);
 const stock=activeVariants.reduce((sum:number,v:any)=>sum+Math.max(0,Number(v.stock)||0),0);
 const inStock=unlimited||stock>0;
 const prepTime=String(store?.preparation_time||store?.preparationTime||'').trim();
 const rules=(Array.isArray(data.rules)?data.rules:storeRules).filter((x:any)=>String(x?.title||'').trim()&&String(x?.description||'').trim());
 const faqs=(Array.isArray(data.faqs)?data.faqs:storeFaqs).filter((x:any)=>String(x?.question||'').trim()&&String(x?.answer||'').trim());
 const toggleInfo=(key:'rules'|'faqs')=>setInfoExpanded(v=>({...v,[key]:!v[key]}));
 const imageCount=Math.max(1,Math.min(200,Number(listingImageCount||product.image_count||1)));
 const onSwipeEnd=(x:number)=>{if(touchStart.current===null)return;const delta=x-touchStart.current;touchStart.current=null;if(Math.abs(delta)>45)setPhoto(i=>Math.min(imageCount-1,Math.max(0,i+(delta>0?1:-1))));};
 const photoUrl=(i:number)=>i===0?`/api/public/products/${product.id}/image`:`/api/public/products/${product.id}/image?index=${i}`;

 return <div className={'chpd '+(theme==='dark'?'chpd-dark':'')} dir="rtl">
  <main className="chpd-main">
   <section className="chpd-gallery chpd-masonry-gallery" aria-label="گالری تصاویر محصول">
    <HorizontalPinterestGallery key={product.id} count={imageCount} url={photoUrl} name={product.name} onOpen={i=>{choosePhoto(i);setTrayVisible(true);openSpotlight()}}/>
    <div className="chpd-overlay-controls">
     <div className="chpd-overlay-right">
      <div className="chpd-menu-anchor"><button aria-label="منوی فروشگاه" aria-expanded={menuOpen} onClick={()=>setMenuOpen(x=>!x)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M10 16h10"/></svg></button>{menuOpen&&<div className="chpd-menu-panel"><button onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>} {theme==='dark'?'حالت روشن':'حالت تاریک'}</button></div>}</div>
      <button aria-label="علاقه‌مندی" aria-pressed={liked} onClick={()=>setLiked(x=>!x)}><Heart fill={liked?'#e23b56':'none'} color={liked?'#e23b56':'currentColor'}/></button>
      <button aria-label="اشتراک‌گذاری" onClick={copyProductLink}><Share2/></button>
     </div>
     <div className="chpd-overlay-left"><button aria-label="سبد خرید" onClick={()=>onCart?.()}><ShoppingBag/></button><button aria-label="بازگشت" onClick={onClose}><ArrowLeft/></button></div>
    </div>
    <div className="chpd-cover-badges">
     <StoreNameBadge name={store?.name||product.store_name||'فروشگاه'} href={storeHref} onClick={onStoreClick}/><span className="chsf-cover-rating"><Star size={16}/>{Number(data.social?.avg_rating||data.social?.rating||0)>0?Number(data.social?.avg_rating||data.social?.rating).toLocaleString('fa-IR',{maximumFractionDigits:1}):'بدون امتیاز'}</span>
    </div>
   </section>
   <div className="chpd-detail">
    <div className="chpd-feedback-links" aria-label="نظرات و پرسش‌های محصول">
     <button type="button" className="chsf-cover-name chpd-feedback-button" onClick={()=>openCommunity('reviews')}><MessageCircle size={16}/><span className="chpd-feedback-title">نظرات محصول</span><ArrowUpRight size={16}/></button>
     <button type="button" className="chsf-cover-name chpd-feedback-button" onClick={()=>openCommunity('questions')}><HelpCircle size={16}/><span className="chpd-feedback-title">پرسش و پاسخ</span><ArrowUpRight size={16}/></button>
    </div>
    <section className="chpd-product-service-card chpd-product-description-card" aria-label="توضیحات محصول">
      <div className="chpd-service-title"><FileText size={19}/><b>توضیحات محصول</b></div>
      <div className="chpd-description-divider" aria-hidden="true"/>
      <div className="chpd-product-name"><Package size={20}/><span>{product.name}</span></div>
      <p className="chpd-description-text"><span className="chpd-description-bullet" aria-hidden="true">●</span><span>{product.description?.trim()||'توضیحی برای این محصول ثبت نشده است.'}</span></p>
    </section>
    {groups.length>0&&<section className="chpd-product-service-card chpd-product-variants-card" aria-label="ویژگی‌های محصول">
      <div className="chpd-service-title"><SlidersHorizontal size={19}/><b>ویژگی‌های محصول</b></div>
      <div className="chpd-description-divider" aria-hidden="true"/>
      <div className="chpd-choice chpd-choice-inline">
        {groups.length>0&&<div className="chpd-variant-groups">{groups.map((group,index)=><div className="chpd-variant-group" key={group.name}>
        <b className="chpd-variant-label"><SlidersHorizontal size={17} aria-hidden="true"/><span>{group.name}</span></b><div className="chpd-variant-options">{group.values.map(value=>{
         const prior=Object.fromEntries(groups.slice(0,index).filter(g=>confirmed[g.name]).map(g=>[g.name,confirmed[g.name]]));
         const enabled=matching({...prior,[group.name]:value}).some((v:any)=>v.unlimited_stock||Number(v.stock)>0);
         const selected=confirmed[group.name]===value;
         return <button type="button" key={value} disabled={!enabled} className={selected?'selected':''} aria-pressed={selected} onClick={()=>{
          const next={...prior,[group.name]:value};setConfirmed(next);setChosen(next);
          const match=groups.every(g=>next[g.name])?matching(next).find((v:any)=>v.unlimited_stock||Number(v.stock)>0):null;
          if(match)onVariant(match);
         }}><span className="chpd-option-value" dir="rtl" lang="fa">{value}</span>{selected&&<Check className="chpd-variant-mark" size={13} aria-hidden="true"/>}</button>
        })}</div></div>)}</div>}

      </div>
    </section>}
    <section className="chpd-product-service-card" aria-label="اطلاعات خرید و فروشگاه">
      <div className="chpd-service-title"><Truck size={19}/><b>اطلاعات خرید و ارسال</b></div>
      <div className="chpd-service-group"><b>روش‌های ارسال فروشگاه</b>
        {shipping.length?shipping.map((method:any,i:number)=><div className="chpd-service-shipping" key={method.id||method.name||i}><span>{method.name}</span><span className="chpd-shipping-meta"><span aria-hidden="true">●</span> {Number(method.price)>0?money(method.price):'رایگان'}{method.delivery_time?` - ${method.delivery_time}`:''}</span></div>):<p className="chpd-service-muted">روش ارسالی ثبت نشده است.</p>}
      </div>
      <div className="chpd-service-row"><b>موجودی محصول</b><strong>{unlimited?<span className="chpd-unlimited"><InfinityIcon size={21} aria-label="نامحدود"/></span>:stock>0?`${stock.toLocaleString('fa-IR')} عدد`:'عدم موجودی'}</strong></div>
      <div className="chpd-service-row"><b>آماده‌سازی سفارش</b><strong>{prepTime||'ثبت نشده'}</strong></div>
      {inStock&&<div className="chpd-service-row"><b>تعداد</b>
    <div className="chpd-counter" aria-label="تعداد محصول" aria-disabled={!inStock}>
      <button type="button" aria-label="کم کردن تعداد" disabled={!inStock||qty<=1} onClick={()=>onQty(Math.max(1,qty-1))}><Minus/></button>
      <b aria-live="polite">{(inStock?qty:1).toLocaleString('fa-IR')}</b>
      <button type="button" aria-label="زیاد کردن تعداد" disabled={!inStock||!!variant&&!variant.unlimited_stock&&qty>=Number(variant.stock||0)} onClick={()=>onQty(qty+1)}><Plus/></button>
    </div>
      </div>}
      <div className="chpd-service-accordions">
        <AccordItem icon={Scale} title="قوانین فروشگاه" expanded={infoExpanded.rules} toggle={()=>toggleInfo('rules')} disabled={false} content={rules.length?<TextEntries defaultFirstExpanded icon={Scale} entries={rules.map((r:any,i:number)=>({id:Number(r.id)||i+1,title:r.title,body:r.description}))}/>:<p className="chpd-service-muted">هنوز قانونی برای نمایش ثبت نشده است.</p>}/>
        <AccordItem title="سؤالات متداول" expanded={infoExpanded.faqs} toggle={()=>toggleInfo('faqs')} disabled={false} content={faqs.length?<TextEntries defaultFirstExpanded entries={faqs.map((f:any,i:number)=>({id:Number(f.id)||i+1,title:f.question,body:f.answer}))}/>:<p className="chpd-service-muted">هنوز سؤال متداولی ثبت نشده است.</p>}/>
      </div>
    </section>
    <section ref={feedbackRef} className="chpd-inline-feedback" aria-label="نظرات و پرسش‌های محصول">
      <StorefrontCommunity embedded initialKind={feedbackKind} storeName={store?.name} onKindChange={setFeedbackKind}/>
    </section>
    {showcase&&<div className="chsf-page" style={{paddingBottom:0}}>{showcase}</div>}
   </div>
  </main>
  <footer className="chpd-buy-card" aria-label="خرید محصول">
   <button type="button" className="chpd-buy-tool" aria-label="خانه" onClick={onStoreClick}><House size={20}/></button>
   {notice&&<div className="chpd-buy-notice" role="status" onClick={()=>setNotice('')}>{notice}</div>}
   <div className="chpd-purchase">
    {inStock?<button type="button" className="chpd-add" aria-disabled={!valid} onClick={()=>{if(!valid){setNotice("لطفاً ویژگی‌های محصول را انتخاب کنید.");return;}onBuy();}}><ShoppingBag size={17}/><span>افزودن به سبد خرید</span></button>:<button type="button" className="chpd-add chpd-notify" onClick={()=>setNotice('امکان ثبت درخواست اطلاع‌رسانی موجودی هنوز فعال نشده است.')}><span>موجود شد خبرم کنید!</span></button>}
   <div className="chpd-buy-amount" aria-live="polite" aria-label={money(Number(variant?.sale_price??product.sale_price)*qty)}>
    <span>{Number(Number(variant?.sale_price??product.sale_price)*qty||0).toLocaleString('fa-IR')}</span>
    <svg className="chpd-price-unit" viewBox="0 0 67.66 125.53" width="10" height="19" fill="currentColor" aria-hidden="true">
  <rect x="28.83" y="86.99" width="9.66" height="9.67"/>
  <path d="M67.49,86.99v28.87c0,2.67-1.08,5.09-2.83,6.84s-4.17,2.83-6.84,2.83H9.84c-5.34,0-9.67-4.33-9.67-9.67v-28.87c2.67,0,5.09,1.08,6.84,2.83s2.83,4.17,2.83,6.84v19.2h47.98v-19.2c0-2.67,1.08-5.09,2.83-6.84s4.17-2.83,6.84-2.83Z"/>
  <path d="M64.66,55.99c-1.75-1.75-4.17-2.83-6.84-2.83h-19.33v19.33H9.67v-29c0-2.67-1.08-5.08-2.83-6.83s-4.17-2.83-6.84-2.83v48.33h67.49v-19.33c0-2.67-1.08-5.09-2.83-6.84ZM48.16,72.49v-9.66h9.66v9.66h-9.66Z"/>
  <path d="M67.49,9.67h-19.33V0h9.66c2.67,0,5.09,1.08,6.84,2.83s2.83,4.17,2.83,6.84Z"/>
  <path d="M29,19.33V0H9.67c-2.67,0-5.09,1.08-6.84,2.83S0,6.99,0,9.66v19.34h19.33v9.66c0,5.34,4.33,9.67,9.67,9.67v-19.33h29c2.67,0,5.08-1.08,6.83-2.83s2.83-4.17,2.83-6.84H29ZM19.33,19.33h-9.66v-9.66h9.66v9.66Z"/>
</svg>
   </div>
   </div>
   <button type="button" className="chpd-buy-tool" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={toggleTheme}>{theme==='dark'?<Sun size={20}/>:<Moon size={20}/>}</button>
  </footer>
  {spotlight&&<div className="chpd-spotlight chpd-smart-spotlight" role="dialog" aria-modal="true" aria-label="نمایش بزرگ تصویر">
    <div className="chpd-overlay-controls chpd-spotlight-controls">
     <div className="chpd-overlay-right">
      <div className="chpd-menu-anchor"><button aria-label="منوی فروشگاه" aria-expanded={menuOpen} onClick={()=>setMenuOpen(x=>!x)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M10 16h10"/></svg></button>{menuOpen&&<div className="chpd-menu-panel"><button onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>} {theme==='dark'?'حالت روشن':'حالت تاریک'}</button></div>}</div>
      <button aria-label="علاقه‌مندی" aria-pressed={liked} onClick={()=>setLiked(x=>!x)}><Heart fill={liked?'#e23b56':'none'} color={liked?'#e23b56':'currentColor'}/></button>
      <button aria-label="اشتراک‌گذاری" onClick={copyProductLink}><Share2/></button>
     </div>
     <div className="chpd-overlay-left"><button aria-label="سبد خرید" onClick={()=>onCart?.()}><ShoppingBag/></button><button aria-label="بازگشت" onClick={closeSpotlight}><ArrowLeft/></button></div>
    </div>
   <div className="chpd-zoom-stage" onTouchStart={e=>{
    const t=e.touches;if(!t.length)return;
    gesture.current={x:t[0].clientX,y:t[0].clientY,distance:t.length>1?touchDistance(t):0,zoom:zoomLive.current,panX:panLive.current.x,panY:panLive.current.y};
   }} onTouchMove={e=>{
    const g=gesture.current;if(!g)return;
    if(e.touches.length>1){
     if(g.distance===0){gesture.current={x:e.touches[0].clientX,y:e.touches[0].clientY,distance:touchDistance(e.touches),zoom:zoomLive.current,panX:panLive.current.x,panY:panLive.current.y};return;}
     const next=Math.max(1,Math.min(5,g.zoom*touchDistance(e.touches)/Math.max(1,g.distance)));
     updateZoom(next);if(next===1)updatePan({x:0,y:0});
    }else if(zoomLive.current>1){
     if(g.distance>0){gesture.current={x:e.touches[0].clientX,y:e.touches[0].clientY,distance:0,zoom:zoomLive.current,panX:panLive.current.x,panY:panLive.current.y};return;}
     const dx=e.touches[0].clientX-g.x,dy=e.touches[0].clientY-g.y;
     if(Math.abs(dx)>5||Math.abs(dy)>5)suppressClick.current=true;
     updatePan({x:g.panX+dx,y:g.panY+dy});
    }
   }} onTouchEnd={e=>{
    const g=gesture.current;if(!g)return;
    if(e.touches.length===1){const t=e.touches[0];gesture.current={x:t.clientX,y:t.clientY,distance:0,zoom:zoomLive.current,panX:panLive.current.x,panY:panLive.current.y};return;}
    if(e.touches.length===0){const x=e.changedTouches[0]?.clientX??g.x,y=e.changedTouches[0]?.clientY??g.y;
     if(zoomLive.current===1&&g.distance===0&&Math.abs(x-g.x)>45&&Math.abs(y-g.y)<90){suppressClick.current=true;choosePhoto((photo+(x>g.x?-1:1)+imageCount)%imageCount);}
     gesture.current=null;
    }
   }} onClick={()=>{
    if(gesture.current)return;
    if(suppressClick.current){suppressClick.current=false;return;}
    const now=Date.now();if(now-lastTap.current<300){updateZoom(zoomLive.current>1?1:2.5);updatePan({x:0,y:0});lastTap.current=0;}
    else{lastTap.current=now;setTrayVisible(v=>!v)};
   }}>
    <img src={photoUrl(photo)} alt={product.name} draggable={false} style={{transform:`translate(${pan.x}px,${pan.y}px) scale(${zoom})`}}/>
   </div>
   {imageCount>1&&trayVisible&&<div className="chpd-spotlight-tray" onClick={e=>e.stopPropagation()}>
    <div className="chpd-spotlight-thumbs" dir="ltr" ref={trayRef}>{Array.from({length:imageCount},(_,i)=>{return <button data-photo-index={i} key={i} type="button" className={'chpd-spotlight-thumb'+(photo===i?' active':'')} onClick={()=>choosePhoto(i)} aria-label={`نمایش تصویر ${i+1}`} aria-pressed={photo===i}><img src={photoUrl(i)} alt="" loading="lazy"/></button>})}</div>
   </div>}
  </div>}
 </div>;
}
