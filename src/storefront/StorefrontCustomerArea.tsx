import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {ArrowLeft,ArrowUpLeft,BookOpen,Check,ChevronDown,ChevronLeft,ChevronUp,Heart,Leaf,LogOut,MapPin,Package,Plus,ShieldCheck,ShoppingBag,Store,Trash2,UserRound,Wallet} from 'lucide-react';
import ShopHeader from './ShopHeader';
import {StorefrontShowcase} from './StorefrontLanding';
import {readFavoriteProductIds,subscribeToFavoriteProducts} from './favorite-products';
import './storefront-customer-area.css';

type Account={phone:string;name:string;birthdate?:string};
type View='home'|'orders'|'addresses'|'favorites'|'profile'|'create-store';
type Address={id:string;title:string;recipient:string;phone:string;address:string;postal:string};
type FavoriteCatalogProduct={id:number;public_id:string;name:string;description?:string|null;tag?:string|null;stock?:number;sale_price?:number;min_sale_price?:number;max_sale_price?:number;avg_rating?:number|null;review_count?:number;image_count?:number;sold_count?:number;store_name?:string|null;store_slug?:string|null};
const views:View[]=['orders','favorites','profile'];
const labels:Record<View,string>={home:'نمای کلی',orders:'سفارش‌ها',addresses:'نشانی‌ها',favorites:'علاقه‌مندی‌ها',profile:'اطلاعات حساب', 'create-store':'ساخت فروشگاه'};
const viewFromUrl=():View=>{const value=new URLSearchParams(location.search).get('view');return (['orders','addresses','favorites','profile','create-store'] as string[]).includes(value||'')?value as View:'orders'};
const demoAddresses:Address[]=[
  {id:'sample-home',title:'خانه',recipient:'کاربر جدید',phone:'09120000000',address:'تهران، خیابان ولیعصر، خیابان توانیر، کوچه ۱۲، پلاک ۸، واحد ۳',postal:'1435678912'},
  {id:'sample-work',title:'محل کار',recipient:'کاربر جدید',phone:'09120000000',address:'تهران، خیابان مطهری، خیابان میرعماد، پلاک ۲۴، طبقه ۲',postal:'1587654321'}
 ];
 const demoOrders=[
  {id:'DKN-10482',date:'۱۴۰۵/۰۹/۱۳',orderedAt:'2026-12-04T10:00:00+03:30',status:'در حال ارسال',tone:'shipping',store:'مهتاب گالری',storeSlug:'mahtabgallerya',items:[{name:'[تست ویترین] پیراهن تابستانی',publicId:'258f268d-745b-4a4d-a79a-788221ae7bf0',quantity:1,unitPrice:780000},{name:'[تست ویترین] عطر',publicId:'d109dfd7-76e6-450a-9412-72f976103978',quantity:1,unitPrice:1650000}],shipping:190000,giftWrap:99000,packaging:0,tax:0,vat:0,discount:0,other:0,total:2719000,paymentMethod:'کارت به کارت',paymentStatus:'پرداخت‌شده',shippingMethod:'پیک شهری',address:'تهران، خیابان ولیعصر، خیابان توانیر، پلاک ۸، واحد ۳'},
  {id:'DKN-10451',date:'۱۴۰۵/۰۹/۱۵',orderedAt:'2026-12-06T08:00:00+03:30',status:'در انتظار پرداخت',tone:'pending',store:'مهتاب گالری',storeSlug:'mahtabgallerya',items:[{name:'[تست ویترین] کیف دستی',publicId:'2c57b799-a22c-4800-ae33-fb8ce3536ddc',quantity:1,unitPrice:990000}],shipping:0,giftWrap:0,packaging:0,tax:0,vat:0,discount:0,other:0,total:990000,paymentMethod:'پرداخت آنلاین',paymentStatus:'پرداخت‌نشده',shippingMethod:'پیک شهری',address:'تهران، خیابان مطهری، خیابان میرعماد، پلاک ۲۴، طبقه ۲'},
  {id:'DKN-10398',date:'۱۴۰۵/۰۹/۰۹',orderedAt:'2026-11-30T12:00:00+03:30',status:'تحویل شده',tone:'success',store:'مهتاب گالری',storeSlug:'mahtabgallerya',items:[{name:'پیراهن طرح خرس',publicId:'b6a8c608-ee84-4a15-9df7-8ab503c58994',quantity:2,unitPrice:250000}],shipping:110000,giftWrap:0,packaging:0,tax:0,vat:0,discount:0,other:0,total:610000,paymentMethod:'اقساطی',paymentStatus:'پرداخت‌شده',shippingMethod:'پست پیشتاز',address:'تهران، میدان ولیعصر، خیابان کریم‌خان، پلاک ۱۶'}
 ];
 const readAddresses=():Address[]=>{try{const raw=localStorage.getItem('dokan_customer_addresses');if(!raw)return demoAddresses;const value=JSON.parse(raw);return Array.isArray(value)&&value.length?value:demoAddresses}catch{return demoAddresses}};
const digits=(value:string)=>value.replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
type Birthdate={day:string;month:string;year:string};
const readBirthdate=(raw?:string):Birthdate=>{try{const value=JSON.parse(raw||'{}');return {day:digits(String(value.day||'')),month:digits(String(value.month||'')),year:digits(String(value.year||''))}}catch{return {day:'',month:'',year:''}}};
const validBirthdate=(value:Birthdate)=>{const d=Number(value.day),m=Number(value.month),y=Number(value.year);if(!/^[0-9]{4}$/.test(value.year)||y<1200||y>1600||m<1||m>12||d<1||d>(m<=6?31:m<=11?30:30))return false;if(m===12&&d===30){const a=y-474,b=474+(a%2820+2820)%2820;return ((b+38)*682)%2816<682}return true};
const IconFor=({view,size=19}:{view:View;size?:number})=>{const props={size,strokeWidth:1.8};switch(view){case'home':return <BookOpen {...props}/>;case'orders':return <Package {...props}/>;case'addresses':return <MapPin {...props}/>;case'favorites':return <Heart {...props}/>;case'profile':return <UserRound {...props}/>;default:return <Store {...props}/>}}

export default function StorefrontCustomerArea({account,onAccountChange,onLogout,theme,onToggleTheme}:{account:Account;onAccountChange:(next:Account)=>void;onLogout:()=>void;theme:'light'|'dark';onToggleTheme:()=>void}){
 const [view,setView]=useState<View>(viewFromUrl);
 const [addresses,setAddresses]=useState<Address[]>(readAddresses);
 const [draft,setDraft]=useState<Address|null>(null);
 const [saved,setSaved]=useState(false);
 const [profileDraft,setProfileDraft]=useState(account);
 const [profileBirthDraft,setProfileBirthDraft]=useState<Birthdate>(()=>readBirthdate(account.birthdate));
 const [profileSaved,setProfileSaved]=useState(false);
 const [profileError,setProfileError]=useState('');

 const [confirmedOrderIds,setConfirmedOrderIds]=useState<string[]>(()=>{try{const value=JSON.parse(localStorage.getItem('dokan_delivery_confirmations')||'[]');return Array.isArray(value)?value:[]}catch{return[]}});
 const [orderClock,setOrderClock]=useState(Date.now());
 const [expandedOrderIds,setExpandedOrderIds]=useState<string[]>([]);
 useEffect(()=>{const timer=window.setInterval(()=>setOrderClock(Date.now()),60_000);return()=>window.clearInterval(timer)},[]);
 const formatOrderMoney=(amount:number)=>Number(amount||0).toLocaleString('fa-IR');
 const orderProductHref=(order:typeof demoOrders[number],publicId:string)=>`/store/${encodeURIComponent(order.storeSlug)}?product=${encodeURIComponent(publicId)}&from=orders`;
 const orderReviewHref=(order:typeof demoOrders[number])=>{const first=order.items[0];const url=new URL(orderProductHref(order,first.publicId),window.location.origin);url.searchParams.set('review','1');return url.pathname+url.search};
 const TomanIcon=()=> <svg className="chca-toman-icon" viewBox="0 0 24 24" aria-label="تومان" role="img"><path d="M5.2 9.2h13.6M7.1 9.2v4.1c0 2.8 1.8 4.2 4.9 4.2h5.2M12 5.2v4"/><circle cx="8.5" cy="5.1" r=".75"/><circle cx="12" cy="5.1" r=".75"/><circle cx="15.5" cy="5.1" r=".75"/></svg>;
 const confirmOrderReceived=(orderId:string)=>{const next=Array.from(new Set([...confirmedOrderIds,orderId]));setConfirmedOrderIds(next);localStorage.setItem('dokan_delivery_confirmations',JSON.stringify(next))};
 const [favoriteIds,setFavoriteIds]=useState<number[]>(readFavoriteProductIds);
 const [catalogProducts,setCatalogProducts]=useState<FavoriteCatalogProduct[]>([]);
 const [favoritesLoading,setFavoritesLoading]=useState(false);
 const [favoritesError,setFavoritesError]=useState('');
 useEffect(()=>{const onPop=()=>setView(viewFromUrl());window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop)},[]);
 useEffect(()=>{setProfileDraft(account);setProfileBirthDraft(readBirthdate(account.birthdate))},[account]);
 useEffect(()=>subscribeToFavoriteProducts(()=>setFavoriteIds(readFavoriteProductIds())),[]);
 useEffect(()=>{
  if(view!=='favorites')return;
  const controller=new AbortController();
  setFavoritesLoading(true);setFavoritesError('');
  fetch('/api/storefront/catalog',{signal:controller.signal})
   .then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||'محصولات علاقه‌مندی دریافت نشدند.');setCatalogProducts(Array.isArray(body.products)?body.products:[])})
   .catch(reason=>{if(reason?.name!=='AbortError')setFavoritesError(reason?.message||'بارگذاری علاقه‌مندی‌ها ناموفق بود.')})
   .finally(()=>{if(!controller.signal.aborted)setFavoritesLoading(false)});
  return()=>controller.abort();
 },[view]);
 const go=(next:View)=>{const url=new URL(location.href);if(next==='home')url.searchParams.delete('view');else url.searchParams.set('view',next);history.pushState({},'',url.pathname+url.search+url.hash);setView(next);setDraft(null);window.scrollTo({top:0,behavior:'smooth'})};
 const persistAddresses=(next:Address[])=>{setAddresses(next);localStorage.setItem('dokan_customer_addresses',JSON.stringify(next));setSaved(true);window.setTimeout(()=>setSaved(false),2200)};
 const submitAddress=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();if(!draft)return;persistAddresses(draft.id?addresses.map(item=>item.id===draft.id?draft:item):[{...draft,id:crypto.randomUUID()},...addresses]);setDraft(null)};
 const saveProfile=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();const phone=digits(profileDraft.phone).replace(/[^0-9]/g,'');if(!/^09[0-9]{9}$/.test(phone)){setProfileError('شماره تماس باید ۱۱ رقم و با ۰۹ شروع شود.');return}if(!validBirthdate(profileBirthDraft)){setProfileError('تاریخ تولد شمسی را کامل و درست وارد کنید.');return}const next={...profileDraft,phone,name:profileDraft.name.trim()||account.name,birthdate:JSON.stringify(profileBirthDraft)};setProfileError('');onAccountChange(next);setProfileDraft(next);setProfileBirthDraft(readBirthdate(next.birthdate));setProfileSaved(true);window.setTimeout(()=>setProfileSaved(false),2200)};
 const toggleOrder=(orderId:string)=>setExpandedOrderIds(current=>current.includes(orderId)?current.filter(id=>id!==orderId):[...current,orderId]);
 const title=labels[view];
 const favoriteProducts=useMemo(()=>catalogProducts.filter(item=>favoriteIds.includes(Number(item.id))),[catalogProducts,favoriteIds]);
 const openFavoriteProduct=(item:FavoriteCatalogProduct)=>{if(!item.store_slug||!item.public_id)return;const url=new URL(`/store/${encodeURIComponent(item.store_slug)}`,window.location.origin);url.searchParams.set('product',item.public_id);url.searchParams.set('from','home');window.location.assign(url.pathname+url.search)};
 const nav=<nav className="chca-nav" aria-label="بخش‌های حساب">{views.map(item=><button type="button" className={view===item?'is-active':''} key={item} onClick={()=>go(item)}><IconFor view={item}/><span>{labels[item]}</span>{item==='orders'&&<ChevronLeft className="chca-nav-arrow" size={15}/>}</button>)}<button type="button" className="chca-nav-logout" onClick={onLogout} aria-label="خروج از حساب"><LogOut size={18}/><span>خروج از حساب</span></button></nav>;
 const quickLinks=useMemo(()=>views,[]);
 return <main className={'chsf-page chca-page'+(view==='favorites'?' chca-favorites-screen':'')+(view==='orders'?' chca-orders-screen':'')} dir="rtl">
  <ShopHeader theme={theme} action="close" showBack={false} profileAsHome onToggleTheme={onToggleTheme}/>
  <div className={'chca-shell'+(view==='favorites'?' chca-favorites-shell':'')}>
   {view!=='orders'&&<div className={'chca-welcome-row'+(view==='profile'?' chca-welcome-profile':view==='favorites'?' chca-welcome-favorites':'')}><div className="chca-welcome-title">{view!=='profile'&&view!=='favorites'&&<h1>{view==='home'?<>خوش اومدی، {account.name}</>:title}</h1>}</div>{view!=='profile'&&view!=='favorites'&&<div className="chca-user-chip"><span className="chca-new-user-badge"><Leaf size={15} aria-hidden="true"/>{account.name}</span></div>}</div>}
   <div className={'chca-layout'+(view==='favorites'?' chca-favorites-layout':'')+(view==='orders'?' chca-orders-layout':'')}><aside className="chca-sidebar"><div className="chca-side-title">حساب من</div>{nav}<div className="chca-sidebar-divider"/><button className="chca-store-link" type="button" onClick={()=>go('create-store')}><span className="chca-side-icon"><Store size={18}/></span><span><b>ساخت فروشگاه</b><small>شروع فروش در دکان</small></span><ArrowUpLeft size={16}/></button></aside>
    <section className={'chca-content'+(view==='profile'?' chca-profile-content':'')+(view==='favorites'?' chca-favorites-content':'')+(view==='orders'?' chca-orders-content':'')} aria-label={title}>
     {view==='home'&&<><div className="chca-home-hero"><div className="chca-hero-copy"><span className="chca-hero-kicker"><ShieldCheck size={15}/> همراه تو در دکان</span><h2>خریدها و انتخاب‌هایت<br/>همیشه مرتب و آماده‌اند.</h2><p>سفارش‌ها، نشانی‌ها و علاقه‌مندی‌ها را از یک جای امن دنبال کن.</p><button type="button" className="chca-dark-button" onClick={()=>go('orders')}>دیدن سفارش‌ها<ArrowLeft size={16}/></button></div><div className="chca-hero-art" aria-hidden="true"><div className="chca-orbit chca-orbit-one"/><div className="chca-orbit chca-orbit-two"/><div className="chca-bag-art"><ShoppingBag size={49} strokeWidth={1.35}/><span><Check size={15}/></span></div><i className="chca-spark chca-spark-a"/><i className="chca-spark chca-spark-b"/></div></div>
      <div className="chca-section-heading"><div><span className="chca-eyebrow">دسترسی سریع</span><h2>حساب دکانت</h2></div></div><div className="chca-shortcuts">{quickLinks.map((item,index)=><button type="button" key={item} className="chca-shortcut" onClick={()=>go(item)}><span className={'chca-shortcut-icon tone-'+index}><IconFor view={item} size={20}/></span><span><b>{labels[item]}</b><small>{item==='orders'?'پیگیری خریدها':item==='addresses'?'مدیریت نشانی‌ها':item==='favorites'?'محصولات نشان‌شده':'ویرایش مشخصات'}</small></span><ArrowLeft size={16}/></button>)}</div>
      <div className="chca-bottom-banner"><span className="chca-banner-icon"><Store size={22}/></span><div><b>فروشگاه خودت را راه بینداز</b><p>محصولاتت را به جمع فروشگاه‌های دکان اضافه کن.</p></div><button type="button" onClick={()=>go('create-store')}>شروع کن<ArrowLeft size={15}/></button></div>
     </>}
     {view==='orders'&&<div className="chca-orders-panel">
       <div className="chca-order-list">{demoOrders.map(order=>{const deliveryReady=orderClock-new Date(order.orderedAt).getTime()>=48*60*60*1000;const received=confirmedOrderIds.includes(order.id);const expanded=expandedOrderIds.includes(order.id);const feeRows=[{label:'هزینهٔ ارسال',amount:order.shipping},{label:'بسته‌بندی هدیه',amount:order.giftWrap},{label:'مالیات',amount:order.tax},{label:'هزینهٔ خدمات',amount:order.other}].filter(fee=>fee.amount>0);return <article className="chca-order-card" key={order.id}>
        <button className="chca-order-heading" type="button" aria-expanded={expanded} aria-controls={'chca-order-details-'+order.id} onClick={()=>toggleOrder(order.id)}><span className="chca-order-id"><b>سفارش {order.id}</b><small>{order.date}</small></span><span className={'chca-order-status tone-'+order.tone}>{order.status}</span>{expanded?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</button>
        {expanded&&<div className="chca-order-expanded" id={'chca-order-details-'+order.id}>
         <section className="chca-order-invoice" aria-label="صورت‌حساب">
          <div className="chca-order-invoice-title"><a href={'/store/'+encodeURIComponent(order.storeSlug)}><Store size={14}/><span>{order.store}</span></a><b>صورت‌حساب</b></div>
          <div className="chca-order-items-card" aria-label="محصولات و هزینه‌ها">
           {order.items.map(item=><div className="chca-invoice-product" key={item.publicId}><a href={orderProductHref(order,item.publicId)}>{item.name}<small>× {item.quantity}</small></a><strong><span>{formatOrderMoney(item.unitPrice*item.quantity)}</span><TomanIcon/></strong></div>)}
           {feeRows.map(fee=><div className="chca-order-invoice-line" key={fee.label}><span>{fee.label}</span><strong><span>{formatOrderMoney(fee.amount)}</span><TomanIcon/></strong></div>)}
           {order.discount>0&&<div className="chca-order-invoice-line"><span>تخفیف</span><strong><span>{formatOrderMoney(order.discount)}</span><TomanIcon/></strong></div>}
           <div className="chca-order-invoice-total"><strong>مبلغ نهایی</strong><strong><span>{formatOrderMoney(order.total)}</span><TomanIcon/></strong></div>
          </div>
         </section>
         <section className="chca-order-meta-card" aria-label="روش پرداخت و ارسال">
          <div className="chca-order-invoice-line"><span>روش پرداخت</span><strong>{order.paymentMethod}</strong></div>
          <div className="chca-order-invoice-line"><span>وضعیت پرداخت</span><strong className="chca-payment-status">{order.paymentStatus}</strong></div>
          <div className="chca-order-invoice-line"><span>روش ارسال</span><strong>{order.shippingMethod}</strong></div>
         </section>
         <section className="chca-order-address"><b>نشانی تحویل</b><p>{order.address}</p></section>
         {received?<button className="chca-order-review-button" type="button" onClick={()=>window.location.assign(orderReviewHref(order))}>ثبت نظر</button>:deliveryReady?<button className="chca-order-received-button" type="button" onClick={()=>confirmOrderReceived(order.id)}>رفیقم، سفارش خود را تحویل گرفته‌ام!</button>:null}
        </div>}
       </article>})}</div>
      </div>}
     {view==='addresses'&&<div className="chca-panel"><div className="chca-panel-heading"><span className="chca-panel-icon"><MapPin size={20}/></span><div><h2>نشانی‌های من</h2><p>برای پرداخت سریع‌تر، نشانی‌های تحویل را مدیریت کن.</p></div><button className="chca-add-button" type="button" onClick={()=>setDraft({id:'',title:'',recipient:account.name,phone:account.phone,address:'',postal:''})}><Plus size={17}/> افزودن نشانی</button></div>
       {saved&&<div className="chca-success"><Check size={16}/> نشانی با موفقیت ذخیره شد.</div>}
       {draft&&<form className="chca-address-form" onSubmit={submitAddress}><div className="chca-form-title"><b>{draft.id?'ویرایش نشانی':'نشانی تازه'}</b><button type="button" onClick={()=>setDraft(null)}>انصراف</button></div><div className="chca-fields"><label>عنوان نشانی<input required value={draft.title} placeholder="مثلاً خانه" onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>نام تحویل‌گیرنده<input required value={draft.recipient} onChange={e=>setDraft({...draft,recipient:e.target.value})}/></label><label>شماره تماس<input required inputMode="tel" dir="ltr" value={draft.phone} onChange={e=>setDraft({...draft,phone:digits(e.target.value).replace(/[^0-9]/g,'').slice(0,11)})}/></label><label>کد پستی<input required inputMode="numeric" dir="ltr" value={draft.postal} onChange={e=>setDraft({...draft,postal:digits(e.target.value).replace(/[^0-9]/g,'').slice(0,10)})}/></label><label className="chca-full-field">نشانی کامل<textarea required rows={3} value={draft.address} onChange={e=>setDraft({...draft,address:e.target.value})}/></label></div><button className="chca-dark-button" type="submit"><Check size={16}/> ذخیره نشانی</button></form>}
       {!draft&&!addresses.length&&<div className="chca-empty chca-empty-compact"><span className="chca-empty-icon"><MapPin size={26}/></span><h3>نشانی‌ای ذخیره نشده</h3><p>یک نشانی اضافه کن تا موقع خرید سریع‌تر انتخابش کنی.</p><button className="chca-dark-button" type="button" onClick={()=>setDraft({id:'',title:'',recipient:account.name,phone:account.phone,address:'',postal:''})}><Plus size={16}/> افزودن اولین نشانی</button></div>}
       {addresses.map(address=><article className="chca-address-card" key={address.id}><span className="chca-address-icon"><MapPin size={19}/></span><div><div className="chca-address-title"><b>{address.title}</b><small>{address.recipient}</small></div><p>{address.address}</p><small dir="ltr">{address.phone} <span>•</span> {address.postal}</small></div><div className="chca-address-actions"><button type="button" aria-label="ویرایش نشانی" onClick={()=>setDraft(address)}><UserRound size={16}/></button><button type="button" aria-label="حذف نشانی" onClick={()=>persistAddresses(addresses.filter(item=>item.id!==address.id))}><Trash2 size={16}/></button></div></article>)}
      </div>}
     {view==='favorites'&&<div className="chca-favorites-page">{favoritesLoading?<div className="chca-favorites-state" role="status">در حال بارگذاری علاقه‌مندی‌ها…</div>:favoritesError?<div className="chca-favorites-state" role="alert">{favoritesError}</div>:favoriteProducts.length?<StorefrontShowcase products={favoriteProducts} onProduct={openFavoriteProduct} heading="" searchPlaceholder="جست‌وجو در علاقه‌مندی‌ها" showStoreFilter stateStorageKey="dokan-favorites-state"/>:<div className="chca-favorites-empty"><Heart size={22}/><h2>هنوز محصولی نشان نکرده‌ای</h2><p>هر محصولی را که لایک کنی، اینجا می‌بینی.</p><a className="chca-dark-button" href="/">رفتن به ویترین محصولات<ArrowLeft size={15}/></a></div>}</div>}
     {view==='profile'&&<div className="chca-panel"><div className="chca-panel-heading chca-profile-heading"><div><h2>اطلاعات حساب</h2></div><span className="chca-new-user-badge"><Leaf size={15} aria-hidden="true"/>{account.name}</span></div>{profileSaved&&<div className="chca-success"><Check size={16}/> اطلاعات حساب ذخیره شد.</div>}{profileError&&<div className="chca-profile-error" role="alert">{profileError}</div>}<form className="chca-profile-form" onSubmit={saveProfile}><label>نام و نام خانوادگی<input value={profileDraft.name} maxLength={80} onChange={e=>setProfileDraft({...profileDraft,name:e.target.value})}/></label><label>شماره تماس<input type="tel" inputMode="tel" autoComplete="tel" maxLength={11} value={profileDraft.phone} dir="ltr" onChange={e=>{setProfileDraft({...profileDraft,phone:digits(e.target.value).replace(/[^0-9]/g,'').slice(0,11)});setProfileError('')}}/></label><div className="chca-birthdate-edit"><span>تاریخ تولد</span><div className="chca-birthdate-fields"><input id="chca-profile-birth-day" aria-label="روز تولد" placeholder="01" autoComplete="bday-day" inputMode="numeric" maxLength={2} value={profileBirthDraft.day} onChange={e=>{const day=digits(e.target.value).replace(/[^0-9]/g,'').slice(0,2);setProfileBirthDraft({...profileBirthDraft,day});setProfileError('');if(day.length===2)document.getElementById('chca-profile-birth-month')?.focus()}}/><input id="chca-profile-birth-month" aria-label="ماه تولد" placeholder="01" autoComplete="bday-month" inputMode="numeric" maxLength={2} value={profileBirthDraft.month} onChange={e=>{const month=digits(e.target.value).replace(/[^0-9]/g,'').slice(0,2);setProfileBirthDraft({...profileBirthDraft,month});setProfileError('');if(month.length===2)document.getElementById('chca-profile-birth-year')?.focus()}}/><input id="chca-profile-birth-year" aria-label="سال تولد شمسی" placeholder="1345" autoComplete="bday-year" inputMode="numeric" maxLength={4} value={profileBirthDraft.year} onChange={e=>{setProfileBirthDraft({...profileBirthDraft,year:digits(e.target.value).replace(/[^0-9]/g,'').slice(0,4)});setProfileError('')}}/></div></div><button className="chca-dark-button" type="submit">ذخیره</button></form></div>}
     {view==='create-store'&&<div className="chca-store-page"><div className="chca-store-illustration"><div className="chca-store-circle"><Store size={38}/></div><span className="chca-store-star star-one">✦</span><span className="chca-store-star star-two">✧</span><span className="chca-store-leaf">✳</span></div><span className="chca-eyebrow">یک قدم تا شروع فروش</span><h2>اینجا می‌تونی فروشگاه خودت رو بسازی.</h2><p>از پنل فروشندگان دکان وارد شو و راه‌اندازی فروشگاهت را ادامه بده. مدیریت محصولات، سفارش‌ها و مشتری‌ها همه در همان پنل انجام می‌شود.</p><a className="chca-dark-button chca-seller-cta" href="/seller">رفتن به پنل فروشگاه‌ها<ArrowLeft size={17}/></a><button type="button" className="chca-text-button" onClick={()=>go('orders')}>فعلاً برگرد به حساب کاربری</button><div className="chca-store-perks"><span><Check size={15}/> راه‌اندازی مرحله‌به‌مرحله</span><span><Check size={15}/> مدیریت یک‌جا در پنل فروشندگان</span></div></div>}
    </section>
   </div>
   <footer className="chca-footer"><span>دکان، برای تجربه‌ی خریدی راحت‌تر</span></footer>
  </div>
  <div className="chca-floating-account-controls"><button className="chca-mobile-logout" type="button" aria-label="خروج از حساب" title="خروج از حساب" onClick={onLogout}><LogOut size={18}/></button><nav className="chca-mobile-nav" aria-label="میان‌برهای حساب">{views.map(item=><button type="button" aria-label={labels[item]} title={labels[item]} className={view===item?'is-active':''} key={item} onClick={()=>go(item)}><IconFor view={item} size={19}/></button>)}</nav><button className="chca-mobile-seller" type="button" aria-label="رفتن به پنل فروشنده" title="پنل فروشنده" onClick={()=>window.location.assign('https://store.domain.site')}><Plus size={19}/></button></div>
 </main>
}
