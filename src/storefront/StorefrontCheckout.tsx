import {customerRequest,customerSignedIn} from './customer-session';
import {useState, useEffect, useRef, type CSSProperties, type FormEvent, type ChangeEvent} from 'react';
import {Copy, NotebookPen, ReceiptText, ShoppingCart, BadgeCheck, ChevronDown, Check, Gift, Store, Star, Upload, Trash2, CreditCard, Percent, X, Truck, Wallet, PartyPopper, House, Building2, MapPin, Lightbulb, AlertTriangle, Sparkles, Heart, Smile, Beer} from 'lucide-react';
import ShopHeader from './ShopHeader';
import {SellerChoiceSelect} from '../shared/controls/SellerChoiceSelect';
import './storefront-checkout.css';
import './storefront-controls.css';
export type CheckoutShipping={id:number;name:string;price:number;delivery_time?:string;requires_postal_code?:boolean};
export type CheckoutSubmission={requestKey:string;expectedTotal:number;recipientName:string;mobile:string;province:string;city:string;address:string;postalCode:string;shippingMethodId:number;giftWrap:boolean;paymentMethod:CheckoutPaymentMethod;receipt?:string;discountCode?:string};
export type CheckoutLine={id:string;name:string;quantity:number;price:number};
export type CheckoutPaymentMethod='card'|'cod'|'online'|'installments';
const readCheckoutBirthday=():{day:string;month:string;year:string}|null=>{
 try{const value=JSON.parse(localStorage.getItem('dokan_checkout_birth_demo_v1')||'null');return value&&typeof value.day==='string'&&typeof value.month==='string'&&typeof value.year==='string'?value:null}catch{return null}
};
export default function StorefrontCheckout({storeName='فروشگاه نمونه دکان',rating=4.8,shipping=[],giftWrapEnabled=false,giftWrapPrice=0,onBack,onOpenCart,onContinue,items=[{id:'demo1',name:'پیراهن طرح خرس',quantity:1,price:250000}],paymentMethods=['card'],paymentCards=[],cardHolder='نام دارنده حساب',cardNumber='',serviceFee=0,tax=0,discount=0,validateCoupon}:{storeName?:string;rating?:number;shipping?:CheckoutShipping[];giftWrapEnabled?:boolean;giftWrapPrice?:number;onBack?:()=>void;onOpenCart?:()=>void;onContinue?:(data:CheckoutSubmission)=>Promise<{id:string}>;items?:CheckoutLine[];paymentMethods?:CheckoutPaymentMethod[];paymentCards?:{id?:number;card_number:string;card_holder:string;is_active?:boolean}[];cardHolder?:string;cardNumber?:string;serviceFee?:number;tax?:number;discount?:number;validateCoupon?:(code:string)=>Promise<{valid:boolean;discount:number}>}){
 const [step,setStep]=useState(window.location.pathname==='/checkout-preview'&&new URLSearchParams(window.location.search).get('step')==='2'?2:1);
 const [celebrationKey,setCelebrationKey]=useState(0);
 const [exitConfirm,setExitConfirm]=useState(false);
 const stepRef=useRef(step);stepRef.current=step;
 const exitRef=useRef(false);exitRef.current=exitConfirm;
 const setCheckoutStep=(next:1|2|3)=>{window.history.pushState({...window.history.state,dokanCheckoutStep:next},'',window.location.href);setStep(next);window.scrollTo?.(0,0)};
 const returnToStore=()=>{if(onBack){onBack();return}const pathname=window.location.pathname;window.location.assign(pathname.startsWith('/store/')?pathname:'/')};
 // Capture hardware/browser Back and iOS edge swipe before the parent storefront popstate handler.
 useEffect(()=>{const handle=(event:PopStateEvent)=>{const current=stepRef.current;
   if(current===3){event.stopImmediatePropagation();window.history.pushState({...window.history.state,dokanCheckoutStep:3},'',window.location.href);setExitConfirm(true);return}
   if(current===2){event.stopImmediatePropagation();setStep(1);window.scrollTo?.(0,0);return}
   // Step one belongs to the storefront; let its existing back handler run.
  };window.addEventListener('popstate',handle,true);return()=>window.removeEventListener('popstate',handle,true)},[]);
 const backCheckout=()=>{if(step===3){setExitConfirm(true);return}if(step===2){setCheckoutStep(1);return}(onBack||(()=>window.history.back()))()};
 const [payment,setPayment]=useState<CheckoutPaymentMethod>(paymentMethods.includes('card')?'card':'cod');const [gatewayOpen,setGatewayOpen]=useState(false);const [installmentOpen,setInstallmentOpen]=useState(false);const [coupon,setCoupon]=useState('');const [couponOpen,setCouponOpen]=useState(false);const [receipt,setReceipt]=useState<string|null>(null);const [receiptName,setReceiptName]=useState('');const [receiptZoom,setReceiptZoom]=useState(false);const [notice,setNotice]=useState('');
 const readTheme=()=>{const saved=localStorage.getItem('sc_theme');return saved==='dark'||(saved!=='light'&&document.documentElement.dataset.theme==='dark')};
 const [dark,setDark]=useState(readTheme);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light'},[dark]);
 useEffect(()=>{const sync=()=>setDark(readTheme());window.addEventListener('pageshow',sync);window.addEventListener('storage',sync);window.addEventListener('popstate',sync);window.addEventListener('dokan-theme-change',sync);return()=>{window.removeEventListener('pageshow',sync);window.removeEventListener('storage',sync);window.removeEventListener('popstate',sync);window.removeEventListener('dokan-theme-change',sync)}},[]);
 const [couponApplied,setCouponApplied]=useState(false);const [couponChecking,setCouponChecking]=useState(false);const [validatedDiscount,setValidatedDiscount]=useState(0);const [form,setForm]=useState({recipientName:'',mobile:'',province:'',city:'',address:'',buildingNumber:'',unit:'',postalCode:''});
 const [birth,setBirth]=useState(()=>readCheckoutBirthday()||({day:'',month:'',year:''}));const [ship,setShip]=useState<number|null>(null);const [gift,setGift]=useState(false);const [club,setClub]=useState(()=>Boolean(readCheckoutBirthday()));
 const ADDRESS_KEY='dokan_checkout_addresses_demo_v1';
 const BIRTH_KEY='dokan_checkout_birth_demo_v1';
 type SavedAddress={id:string;title:string;recipientName:string;mobile:string;province:string;city:string;address:string;buildingNumber:string;unit:string;postalCode:string};
 const [savedAddresses,setSavedAddresses]=useState<SavedAddress[]>([]);
 const [hasBirthday,setHasBirthday]=useState(()=>Boolean(readCheckoutBirthday()));
 const [addressModal,setAddressModal]=useState<'choose'|'save'|null>(null);
 const [addressTitle,setAddressTitle]=useState('خانه');
 const [pendingDelete,setPendingDelete]=useState<SavedAddress|null>(null);
 // Keep the underlying checkout document stationary while the full-screen address view is open.
 useEffect(()=>{
  if((!addressModal&& !pendingDelete)||step!==1)return;
  const html=document.documentElement;
  const body=document.body;
  const previousHtmlOverflow=html.style.overflow;
  const previousBodyOverflow=body.style.overflow;
  html.style.overflow='hidden';
  body.style.overflow='hidden';
  return()=>{html.style.overflow=previousHtmlOverflow;body.style.overflow=previousBodyOverflow};
 },[addressModal,pendingDelete,step]);
 const digitsOnly=(value:string)=>value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632)));
 const [savingAddress,setSavingAddress]=useState(false);
 const [profileMode]=useState(customerSignedIn);
 type ProfileAddress={id:string;title:string;recipient:string;phone:string;address:string;postal:string;province:string;city:string};
 useEffect(()=>{
   const abort=new AbortController();
   const stored=readCheckoutBirthday();
   if(stored){setHasBirthday(true);setBirth(stored);setClub(true)}
   async function loadAddresses(){
     try {
       const list:SavedAddress[]=profileMode
         ? (await customerRequest<ProfileAddress[]>('/addresses',{signal:abort.signal})).map(row=>{
             const parts=row.address.match(/^(.*)، پلاک (.+)، واحد (.+)$/s);
             return {id:row.id,title:row.title,recipientName:row.recipient,mobile:row.phone,
               province:row.province||'',city:row.city||'',postalCode:row.postal||'',
               address:parts?.[1]||row.address,buildingNumber:parts?.[2]||'',unit:parts?.[3]||''};
           })
         : JSON.parse(localStorage.getItem(ADDRESS_KEY)||'[]');
       if(!abort.signal.aborted&&Array.isArray(list)){
         setSavedAddresses(list);
         if(list.length)setAddressModal('choose');
       }
     } catch {if(!abort.signal.aborted)setNotice('دریافت نشانی‌ها انجام نشد.')}
   }
   void loadAddresses();
   return ()=>abort.abort();
 },[profileMode]);
 const advance=()=>setCheckoutStep(2);
 const saveAddress=async()=>{
   if(savingAddress)return;
   const title=addressTitle.trim();
   if(!title){setNotice('عنوان نشانی را وارد کنید.');return}
   setSavingAddress(true);
   try {
     if(profileMode){
       const saved=await customerRequest<{id:string}>('/addresses',{method:'PUT',body:JSON.stringify({
         title,recipient:form.recipientName,phone:digitsOnly(form.mobile),province:form.province,city:form.city,
         address:form.address+'، پلاک '+form.buildingNumber+'، واحد '+form.unit,postal:digitsOnly(form.postalCode)
       })});
       setSavedAddresses(rows=>[{...form,id:saved.id,title},...rows]);
     } else {
       const next=[...savedAddresses,{...form,id:String(Date.now()),title}];
       localStorage.setItem(ADDRESS_KEY,JSON.stringify(next));setSavedAddresses(next);
     }
     setAddressModal(null);advance();
   }catch(error){setAddressModal(null);setNotice((error as Error).message)}
   finally{setSavingAddress(false)}
 };
 const deleteAddress=async(id:string)=>{
   const next=savedAddresses.filter(a=>a.id!==id);
   try{
     if(profileMode)await customerRequest('/addresses/'+id,{method:'DELETE'});
     else localStorage.setItem(ADDRESS_KEY,JSON.stringify(next));
     setSavedAddresses(next);setPendingDelete(null);
   }catch{setPendingDelete(null);setNotice('حذف نشانی انجام نشد.')}
 };
 const addressIcon=(title:string)=>title==='خانه'?<House size={20}/>:title==='محل کار'?<Building2 size={20}/>:<MapPin size={20}/>;
 const selectAddress=(a:SavedAddress)=>{setForm({recipientName:a.recipientName,mobile:digitsOnly(a.mobile),province:a.province,city:a.city,address:a.address,buildingNumber:a.buildingNumber,unit:a.unit,postalCode:a.postalCode||''});setAddressModal(null);setNotice('')};
 const completeAddress=()=>{if(savedAddresses.some(a=>['recipientName','mobile','province','city','address','buildingNumber','unit','postalCode'].every(k=>a[k as keyof SavedAddress]===form[k as keyof typeof form]))){advance();return}setAddressModal('save')};
 const update=(key:keyof typeof form,value:string|boolean)=>setForm(f=>({...f,[key]:value}));
 useEffect(()=>{setShip(current=>shipping.length&&(current===null||!shipping.some(option=>option.id===current))?shipping[0].id:current)},[shipping]);
 const selectedShipping=shipping.find(s=>s.id===ship);
 const postalRequired=selectedShipping?.requires_postal_code!==false;
 const submit=(e:FormEvent)=>{e.preventDefault();const labels:{[key:string]:string}={recipientName:'نام و نام خانوادگی',mobile:'شماره موبایل',province:'استان',city:'شهر',address:'نشانی پستی',buildingNumber:'پلاک'};for(const [key,label] of Object.entries(labels)){if(!form[key as keyof typeof form].trim()){setNotice(`لطفاً ${label} را وارد کنید.`);return}}if(!/^09\d{9}$/.test(digitsOnly(form.mobile))){setNotice('شماره موبایل معتبر وارد کنید.');return}if(!form.unit.trim()){setNotice('لطفاً واحد را وارد کنید.');return}if(postalRequired&&!/^[0-9۰-۹٠-٩]{10}$/.test(form.postalCode)){setNotice('لطفا کد پستی ۱۰ رقمی را وارد کنید.');return}if(ship===null){setNotice('لطفاً روش ارسال را انتخاب کنید.');return}setNotice('');completeAddress();};
 const validBirth=()=>{const d=Number(birth.day),m=Number(birth.month),y=Number(birth.year);if(!/^\d{4}$/.test(birth.year)||y<1200||y>1600||m<1||m>12||d<1||d>(m<=6?31:m<=11?30:30))return false;if(m===12&&d===30){const a=y-474,b=474+(a%2820+2820)%2820;return ((b+38)*682)%2816<682}return true};
 const copyText=async(value:string)=>{const text=String(value||'').trim();if(!text){setNotice('اطلاعاتی برای کپی وجود ندارد.');return}try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text)}else{throw new Error('clipboard unavailable')}setNotice('با موفقیت ذخیره شد.')}catch{try{const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();const copied=document.execCommand('copy');area.remove();setNotice(copied?'با موفقیت ذخیره شد.':'کپی انجام نشد.')}catch{setNotice('کپی انجام نشد.')}}};
 const money=(n:number)=>n.toLocaleString('fa-IR')+' تومان';
 const subtotal=items.reduce((sum,item)=>sum+item.price*item.quantity,0);const shippingPrice=shipping.find(s=>s.id===ship)?.price||0;const giftPrice=giftWrapEnabled&&gift?giftWrapPrice:0;const appliedDiscount=couponApplied?validatedDiscount:0;const total=Math.max(0,subtotal+shippingPrice+giftPrice+serviceFee+tax-appliedDiscount);
 useEffect(()=>{const code=coupon.trim();setCouponApplied(false);setValidatedDiscount(0);setCouponChecking(false);if(!code||!validateCoupon)return;let cancelled=false;const timer=window.setTimeout(()=>{setCouponChecking(true);void validateCoupon(code).then(result=>{if(cancelled)return;if(result.valid&&Number.isFinite(result.discount)&&result.discount>=0){setValidatedDiscount(result.discount);setCouponApplied(true)}else{setCouponApplied(false)}}).catch(()=>{if(!cancelled)setCouponApplied(false)}).finally(()=>{if(!cancelled)setCouponChecking(false)})},650);return()=>{cancelled=true;window.clearTimeout(timer)}},[coupon,validateCoupon]);
 // Keep receipt previews as object URLs: reading multi-megabyte images as base64
 // caused avoidable memory pressure and intermittent FileReader failures on mobile.
 const submitting=useRef(false);
 const requestKey=useRef<string|null>(null);
 const [orderId,setOrderId]=useState<string|null>(null);
 const [savingOrder,setSavingOrder]=useState(false);
 const selectedReceipt=useRef<File|null>(null);
 const receiptObjectUrl=useRef<string|null>(null);
 const receiptSelection=useRef(0);
 useEffect(()=>()=>{receiptSelection.current++;if(receiptObjectUrl.current)URL.revokeObjectURL(receiptObjectUrl.current)},[]);
 const clearReceipt=()=>{selectedReceipt.current=null;receiptSelection.current++;if(receiptObjectUrl.current){URL.revokeObjectURL(receiptObjectUrl.current);receiptObjectUrl.current=null}setReceipt(null);setReceiptName('');setReceiptZoom(false)};
 const uploadReceipt=(e:ChangeEvent<HTMLInputElement>)=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setNotice('لطفاً یک فایل تصویری معتبر انتخاب کنید.');return}
  if(file.size>5*1024*1024){setNotice('حجم تصویر رسید باید کمتر از ۵ مگابایت باشد.');return}
  if(file.size===0){setNotice('فایل انتخاب‌شده خالی است.');return}
  const selection=++receiptSelection.current;
  let url:string;
  try{url=URL.createObjectURL(file)}catch{setNotice('بازکردن تصویر ممکن نشد؛ دوباره انتخاب کنید.');return}
  const preview=new Image();
  preview.onload=()=>{
   if(selection!==receiptSelection.current){URL.revokeObjectURL(url);return}
   if(receiptObjectUrl.current)URL.revokeObjectURL(receiptObjectUrl.current);
   receiptObjectUrl.current=url;selectedReceipt.current=file;setReceipt(url);setReceiptName(file.name);setNotice('');
  };
  preview.onerror=()=>{URL.revokeObjectURL(url);if(selection===receiptSelection.current)setNotice('تصویر بارگذاری نشد، دوباره سعی کنید.')};
  preview.src=url;
 };
 const submitOrder=async()=>{
  if(submitting.current)return;
  if(!onContinue){setNotice('این صفحه پیش‌نمایش است.');return}
  if(!selectedShipping){setNotice('روش ارسال را انتخاب کنید.');return}
  if(payment==='card'&&!selectedReceipt.current){setNotice('لطفاً تصویر رسید پرداخت را بارگذاری کنید.');return}
  submitting.current=true;setSavingOrder(true);setNotice('');
  try{
   const file=payment==='card'?selectedReceipt.current:null;
   const receipt=file?await (async()=>{
    if(typeof file.arrayBuffer==='function'){
     try{
      const bytes=new Uint8Array(await file.arrayBuffer());
      let base64='';
      const chunkSize=0x6000;
      for(let offset=0;offset<bytes.length;offset+=chunkSize){
       const chunk=bytes.subarray(offset,Math.min(offset+chunkSize,bytes.length));
       base64+=btoa(String.fromCharCode(...chunk));
      }
      return `data:${file.type};base64,${base64}`;
     }catch{}
    }
    return await new Promise<string>((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('خواندن تصویر رسید انجام نشد.'));
     reader.onerror=()=>reject(new Error('خواندن تصویر رسید انجام نشد.'));
     reader.onabort=()=>reject(new Error('خواندن تصویر رسید متوقف شد؛ دوباره انتخاب کنید.'));
     try{reader.readAsDataURL(file)}catch{reject(new Error('خواندن تصویر رسید انجام نشد؛ دوباره انتخاب کنید.'))}
    });
   })():undefined;
   const normalize=(text:string)=>text.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632)));
   if(!requestKey.current){
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&0x0f)|0x40;
    bytes[8]=(bytes[8]&0x3f)|0x80;
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    requestKey.current=hex.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
   }
   const result=await onContinue({...form,requestKey:requestKey.current,expectedTotal:total,mobile:normalize(form.mobile).replace(/\D/g,''),postalCode:normalize(form.postalCode).replace(/\D/g,''),address:[form.address,form.buildingNumber&&'پلاک '+form.buildingNumber,form.unit&&'واحد '+form.unit].filter(Boolean).join('، '),shippingMethodId:selectedShipping.id,giftWrap:giftWrapEnabled&&gift,paymentMethod:payment,receipt,discountCode:couponApplied?coupon.trim():undefined});
   setOrderId(result.id);setCelebrationKey(v=>v+1);setCheckoutStep(3);
  }catch(error){setNotice(error instanceof Error?error.message:'ثبت سفارش انجام نشد.')}
  finally{submitting.current=false;setSavingOrder(false)}
 };
 const methodList:CheckoutPaymentMethod[]=['card','cod'];const enabled=methodList.filter(m=>paymentMethods.includes(m));const methodLabel={card:'کارت به کارت',cod:'پرداخت هنگام تحویل',online:'درگاه پرداخت آنلاین',installments:'پرداخت اقساطی'};
 const renderCartHeader=(onAction:()=>void)=><ShopHeader theme={dark?'dark':'light'} action="close" showCheckoutCart onCart={onOpenCart||onBack||(()=>window.history.back())} onAction={onAction} onToggleTheme={()=>{const v=!dark;setDark(v);localStorage.setItem('sc_theme',v?'dark':'light');document.documentElement.dataset.theme=v?'dark':'light';window.dispatchEvent(new Event('dokan-theme-change'))}}/>;
 return <main className={'chco chsf-page '+(dark?'chco-dark':'')} dir="rtl">
  {renderCartHeader(backCheckout)}
  {step===1&&<button type="button" className="chco-addresses-pill chco-addresses-full" onClick={()=>setAddressModal('choose')}><MapPin size={14}/> لیست آدرس‌های ذخیره‌شده</button>}
  
  {notice&&<div className={"chco-toast "+(step===2?"chco-payment-toast":"")} role="status" onClick={()=>setNotice('')}>{notice}</div>}
  {step===3?<section className="chco-success" aria-label="تأیید سفارش">
   <div className="chco-success-main">
    <div className="chco-success-celebration">
     <div className="chco-confetti" aria-hidden="true" key={celebrationKey}>{Array.from({length:36},(_,i)=><i key={i} style={{'--i':i,'--angle':`${i*137.5}deg`,'--distance':`${Math.round((95+(i%6)*27)*1.3125)}px`,'--delay':`${(i%7)*35}ms`,'--tone':i%6} as CSSProperties}/>)}</div>
     <div className="chco-success-seal" aria-hidden="true"><BadgeCheck className="chco-success-cloud"/></div>
    </div>
    <h4 className="chco-success-title">سفارش شما با موفقیت ثبت شد!</h4>
    <p className="chco-success-description">سفارش شما در انتظار بررسی و پردازش است.</p>
   </div>
   <div className="chco-success-bottom"><div className="chco-success-thanks"><Beer aria-hidden="true"/><span>با تشکر از اعتماد و همراهی شما</span></div><footer className="chco-footer"><button type="button" onClick={()=>window.location.assign('/account?view=orders&order='+encodeURIComponent(orderId||''))}>مشاهده و بررسی سفارش {orderId}</button></footer></div>
  </section>:step===1?<form className="chco-form" noValidate onSubmit={submit}>
   <div className="chco-two chco-contact-row">
    <label><span className="chco-recipient-title">نام و نام خانوادگی</span><input required autoComplete="name" value={form.recipientName} onChange={e=>update('recipientName',e.target.value)}/></label>
    <label>شماره موبایل<input required minLength={11} maxLength={11} pattern="09[0-9]{9}" inputMode="tel" autoComplete="tel" value={form.mobile} onChange={e=>update('mobile',digitsOnly(e.target.value))}/></label>
   </div>
   <div className="chco-two"><label>استان<input required autoComplete="address-level1" value={form.province} onChange={e=>update('province',e.target.value)}/></label><label>شهر<input required autoComplete="address-level2" value={form.city} onChange={e=>update('city',e.target.value)}/></label></div>
   <label>نشانی کامل پستی<textarea required rows={3} autoComplete="street-address" value={form.address} onChange={e=>update('address',e.target.value)}/></label>
   <div className="chco-two"><label>پلاک<input required inputMode="numeric" value={form.buildingNumber} onChange={e=>update('buildingNumber',e.target.value)}/></label><label>واحد<input required inputMode="numeric" value={form.unit} onChange={e=>update('unit',e.target.value)}/></label></div>
   {postalRequired&&<label>کد پستی<input required inputMode="numeric" pattern="[0-9۰-۹٠-٩]{10}" maxLength={10} value={form.postalCode} onChange={e=>update('postalCode',e.target.value)}/></label>}
   <section className="chco-shipping-section" aria-label="روش‌های ارسال"><div className="chco-shipping-heading"><Truck size={17} aria-hidden="true"/><strong>روش‌های ارسال</strong></div><div className="chco-seller-shipping"><SellerChoiceSelect value={ship===null?'':String(ship)} placeholder="انتخاب روش ارسال" options={shipping.map(s=>({value:String(s.id),label:`${s.name} . ${money(s.price)}${s.delivery_time?' . '+s.delivery_time:''}`}))} onChange={value=>setShip(Number(value))}/>{!shipping.length&&<p className="chco-shipping-empty">روش ارسالی برای این فروشگاه دریافت نشده است.</p>}</div></section>
   <footer className="chco-footer"><button type="submit">ادامه و مشاهده پیش‌فاکتور</button></footer>
  </form>:<section className="chco-invoice">
   <h3 className="chco-section-title"><ShoppingCart size={17}/>صورت حساب</h3>
   <div className="chco-invoice-card">
    {items.map(item=><div className="chco-invoice-line" key={item.id}><span>{item.name} × {item.quantity.toLocaleString('fa-IR')}</span><strong>{money(item.price*item.quantity)}</strong></div>)}
    {[
      {key:'shipping',label:'هزینه ارسال',value:shippingPrice},
      {key:'service',label:'هزینه خدمات و بسته‌بندی',value:serviceFee},
      ...(giftWrapEnabled?[{key:'gift',label:'بسته‌بندی هدیه',value:giftPrice}]:[]),
      {key:'tax',label:'مالیات و ارزش افزوده',value:tax},
      ...(couponApplied?[{key:'discount',label:'کد تخفیف',value:-appliedDiscount}]:[])
    ].sort((a,b)=>Number(a.value===0)-Number(b.value===0)).map(row=><div className="chco-invoice-line" key={row.key}><span>{row.label}</span><strong>{money(row.value)}</strong></div>)}
    <div className="chco-invoice-total"><span>مبلغ قابل پرداخت</span><strong>{money(total)}</strong></div>
   </div>


   {giftWrapEnabled&&<label className="chco-gift chco-gift-invoice"><Gift className="chco-gift-icon" size={20}/><span>بسته‌بندی هدیه</span><strong>{giftWrapPrice?money(giftWrapPrice):'رایگان'}</strong><input type="checkbox" checked={gift} onChange={e=>setGift(e.target.checked)}/></label>}
   <div className="chco-club-group">
    <label className="chco-gift chco-gift-invoice chco-club-toggle"><PartyPopper className="chco-club-icon" size={20}/><span>عضویت در باشگاه مشتریان</span><input type="checkbox" role="switch" aria-label="عضویت در باشگاه مشتریان" aria-expanded={club&&!hasBirthday} aria-controls="chco-club-fields" checked={club} onChange={e=>setClub(e.target.checked)}/></label>
    {club&&!hasBirthday&&<div id="chco-club-fields" className="chco-club-fields"><div className="chco-birth"><label><span className="chco-sr-only">روز تولد</span><input aria-label="روز تولد" inputMode="numeric" placeholder="روز تولد" maxLength={2} value={birth.day} onChange={e=>setBirth(v=>({...v,day:e.target.value.replace(/\D/g,'')}))}/></label><label><span className="chco-sr-only">ماه تولد</span><input aria-label="ماه تولد" inputMode="numeric" placeholder="ماه تولد" maxLength={2} value={birth.month} onChange={e=>setBirth(v=>({...v,month:e.target.value.replace(/\D/g,'')}))}/></label><label><span className="chco-sr-only">سال تولد شمسی</span><input aria-label="سال تولد شمسی" inputMode="numeric" placeholder="سال تولد" maxLength={4} value={birth.year} onChange={e=>setBirth(v=>({...v,year:e.target.value.replace(/\D/g,'')}))}/></label></div></div>}
   </div>
   <h3 className="chco-section-title"><Wallet size={17}/>روش پرداخت</h3>
   {enabled.length?<div className="chco-payment-grid">{enabled.map(method=><button type="button" key={method} className={'chco-payment-choice '+(payment===method?'selected':'')} onClick={()=>setPayment(method)}><span className="chco-radio">{payment===method&&<Check size={14}/>}</span><span>{methodLabel[method]}</span><CreditCard size={18}/></button>)}</div>:<p className="chco-note">روش پرداخت فعالی برای این فروشگاه وجود ندارد.</p>}
   {payment==='online'&&enabled.includes('online')&&<><button className="chco-select" onClick={()=>setGatewayOpen(v=>!v)} type="button">انتخاب درگاه پرداخت <ChevronDown size={18}/></button>{gatewayOpen&&<p className="chco-note">درگاه‌های فعال فروشگاه پس از اتصال به تنظیمات فروشنده نمایش داده می‌شوند.</p>}</>}
   {payment==='installments'&&enabled.includes('installments')&&<><button className="chco-select" onClick={()=>setInstallmentOpen(v=>!v)} type="button">انتخاب طرح اقساط <ChevronDown size={18}/></button>{installmentOpen&&<p className="chco-note">طرح‌های اقساط فعال فروشگاه پس از اتصال نمایش داده می‌شوند.</p>}</>}
   <div className={"chco-coupon-card "+(couponApplied?"chco-coupon-valid":"")}><label className="chco-gift chco-gift-invoice chco-coupon-activate"><Percent size={18}/><span>کد تخفیف</span><input type="checkbox" checked={couponOpen} onChange={e=>setCouponOpen(e.target.checked)} aria-label="فعال‌سازی کد تخفیف"/></label>{couponOpen&&<div className="chco-coupon-field"><input value={coupon} onChange={e=>setCoupon(e.target.value)} aria-label="کد تخفیف" placeholder="کد تخفیف را وارد کنید"/><span className="chco-coupon-status" aria-live="polite">{couponApplied?<Check size={19} aria-label="کد معتبر"/>:couponChecking?<span className="chco-coupon-spinner" aria-label="در حال بررسی"/>:null}</span></div>}{couponOpen&&coupon.trim()&&!validateCoupon&&<small className="chco-coupon-note">اعتبارسنجی کد تخفیف پس از اتصال به سرور فعال می‌شود.</small>}</div>
   {payment==='card'&&enabled.includes('card')&&<>
    <div className="chco-bank-accounts">{(paymentCards.length?paymentCards.filter(account=>account.is_active!==false):cardNumber?[{card_holder:cardHolder,card_number:cardNumber}]:[]).map((account,i)=><div className="chco-bank-card" key={account.id??i}>
       <button type="button" className="chco-bank-holder" title="کپی نام دارنده حساب" onClick={()=>copyText(account.card_holder)}>{account.card_holder}</button>
       <button type="button" className="chco-bank-number" title="کپی شماره کارت" onClick={()=>copyText(account.card_number)}><span className="chco-card-digits" dir="ltr">{account.card_number.replace(/\s/g,'').replace(/(.{4})/g,'$1 ').trim()}</span></button>
     </div>)}</div>
    {payment==='card'&&enabled.includes('card')&&<div className="chco-receipt-group"><label className="chco-receipt-upload"><Upload size={18}/> {receipt?'تغییر تصویر رسید':'بارگذاری تصویر رسید'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadReceipt}/></label>{receipt&&<div className="chco-receipt"><button type="button" className="chco-receipt-thumb" onClick={()=>setReceiptZoom(true)}><img src={receipt} alt="تصویر رسید بارگذاری‌شده"/><span>{receiptName}</span></button><button type="button" className="chco-receipt-delete" aria-label="حذف رسید" onClick={clearReceipt}><Trash2 size={16}/></button></div>}</div>}
   </>}
   <footer className="chco-footer chco-footer-two"><div className="chco-address-save-note"><p className="chco-address-heading-hint"><Lightbulb size={17} aria-hidden="true"/>{payment==='card'?'پس از تایید رسید پرداخت، سفارش شما نهایی میشود.':'مبلغ سفارش هنگام تحویل دریافت می‌شود.'}</p><button type="button" className="chco-address-skip" onClick={()=>setCheckoutStep(1)}><span>بازگشت به مرحله قبل</span></button></div><div className="chco-footer-actions"><button type="button" disabled={!enabled.length||savingOrder} onClick={()=>void submitOrder()}>ادامه و ثبت نهایی سفارش</button></div></footer>
   {receiptZoom&&receipt&&<div className="chco-lightbox" role="dialog" aria-modal="true" aria-label="نمایش رسید"><button type="button" onClick={()=>setReceiptZoom(false)} aria-label="بستن"><X size={25}/></button><img src={receipt} alt="رسید پرداخت"/></div>}
  </section>}
  {addressModal&&step===1&&<div className="chco-address-overlay" role="presentation"><section className={`chco-address-dialog ${addressModal==='choose'?'chco-address-dialog-choose':'chco-address-dialog-save'}`} role="dialog" aria-modal="true" aria-label={addressModal==='choose'?'انتخاب نشانی':'ذخیره نشانی'}>
   {addressModal==='choose'?<>{renderCartHeader(returnToStore)}<div className="chco-address-list">{savedAddresses.map(a=><article className="chco-address-item" key={a.id}><button className="chco-address-pick" type="button" onClick={()=>selectAddress(a)}><span className="chco-address-item-icon">{addressIcon(a.title)}</span><span className="chco-address-item-content"><strong>{a.title}</strong><span>{a.province}، {a.city}، {a.address}، پلاک {a.buildingNumber}، واحد {a.unit}</span></span></button><button className="chco-address-delete" type="button" aria-label={`حذف نشانی ${a.title}`} title="حذف نشانی" onClick={()=>setPendingDelete(a)}><Trash2 size={19}/></button></article>)}</div><div className="chco-address-bottom"><p className="chco-address-heading-hint"><Lightbulb size={17}/>نشانی موردنظرتان را انتخاب کنید یا نشانی تازه‌ای اضافه کنید.</p><button type="button" className="chco-address-primary" onClick={()=>{setForm({recipientName:'',mobile:'',province:'',city:'',address:'',buildingNumber:'',unit:'',postalCode:''});setAddressModal(null)}}>افزودن نشانی جدید</button></div></>:<>{renderCartHeader(()=>{setAddressModal(null);setNotice('')})}<div className="chco-address-presets">{['خانه','محل کار','سایر'].map(t=><button type="button" className={addressTitle===t?'active':''} key={t} onClick={()=>setAddressTitle(t)}><span>{t}</span></button>)}</div><input aria-label="عنوان نشانی" value={addressTitle} onChange={e=>setAddressTitle(e.target.value)}/><div className="chco-address-save-footer"><div className="chco-address-save-note"><p className="chco-address-heading-hint"><Lightbulb size={17}/>این نشانی با چه عنوانی ذخیره شود؟</p><button type="button" className="chco-address-skip" onClick={()=>{setAddressModal(null);advance()}}><span>رد کردن</span></button></div><div className="chco-address-save-actions"><button type="button" className="chco-address-primary" disabled={savingAddress} onClick={saveAddress}>ذخیره نشانی</button></div></div></>}
  </section></div>}
  {exitConfirm&&<div className="chco-confirm-overlay" role="presentation"><section className="chco-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="chco-exit-title" aria-describedby="chco-exit-description"><span className="chco-confirm-icon"><AlertTriangle size={23}/></span><h2 id="chco-exit-title">بازگشت به فروشگاه</h2><p id="chco-exit-description">می‌خواهید از صفحه تأیید سفارش خارج شوید و به فروشگاه برگردید؟</p><div className="chco-confirm-actions"><button type="button" onClick={()=>setExitConfirm(false)}>ماندن در این صفحه</button><button type="button" className="chco-confirm-danger" onClick={returnToStore}>بازگشت به فروشگاه</button></div></section></div>}
  {pendingDelete&&<div className="chco-confirm-overlay" role="presentation"><section className="chco-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="chco-confirm-title" aria-describedby="chco-confirm-description"><span className="chco-confirm-icon"><AlertTriangle size={23}/></span><h2 id="chco-confirm-title">حذف نشانی</h2><p id="chco-confirm-description">نشانی «{pendingDelete.title}» کاملاً حذف شود؟ این کار قابل بازگشت نیست.</p><div className="chco-confirm-actions"><button type="button" onClick={()=>setPendingDelete(null)}>انصراف</button><button type="button" className="chco-confirm-danger" onClick={()=>deleteAddress(pendingDelete.id)}>حذف نشانی</button></div></section></div>}
 </main>;
}
