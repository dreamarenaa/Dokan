import { displayOrderNumber } from '../core/order-display';
import {useState, useEffect, useRef, type CSSProperties, type FormEvent, type ChangeEvent} from 'react';
import {Copy, NotebookPen, ReceiptText, ShoppingCart, BadgeCheck, ChevronDown, Check, Gift, Store, Star, Upload, Trash2, CreditCard, Percent, X, Truck, Wallet, PartyPopper, House, Building2, MapPin, Lightbulb, AlertTriangle, Sparkles, Heart, Smile, Beer} from 'lucide-react';
import {splitCustomerAddress,formatCustomerAddress} from '../core/customer-address';
import {rememberStorefrontOrigin} from './CustomerProfileMenu';
import ShopHeader from './ShopHeader';
import {customerRequest,customerSignedIn,CustomerApiError,clearCustomerSession,type CustomerAccount} from './customer-session';
import {SellerChoiceSelect} from '../shared/controls/SellerChoiceSelect';
import './storefront-checkout.css';
import './storefront-controls.css';
export type CheckoutShipping={id:number;name:string;price:number;delivery_time?:string;requires_postal_code?:boolean};
export type CheckoutSubmission={requestKey:string;expectedTotal:number;recipientName:string;mobile:string;province:string;city:string;address:string;postalCode?:string;shippingMethodId:number;giftWrap:boolean;paymentMethod:CheckoutPaymentMethod;receipt?:string;discountCode?:string};
export type CheckoutLine={id:string;name:string;quantity:number;price:number};
export type CheckoutPaymentMethod='card'|'cod'|'online'|'installments';
export default function StorefrontCheckout({storeName='فروشگاه نمونه دکان',rating=4.8,shipping=[],giftWrapEnabled=false,giftWrapPrice=0,onBack,onOpenCart,onContinue,items=[{id:'demo1',name:'پیراهن طرح خرس',quantity:1,price:250000}],paymentMethods=['card'],paymentCards=[],cardHolder='نام دارنده حساب',cardNumber='',serviceFee=0,tax=0,discount=0,validateCoupon}:{storeName?:string;rating?:number;shipping?:CheckoutShipping[];giftWrapEnabled?:boolean;giftWrapPrice?:number;onBack?:()=>void;onOpenCart?:()=>void;onContinue?:(data:CheckoutSubmission)=>Promise<{id:string;publicId?:string}>;items?:CheckoutLine[];paymentMethods?:CheckoutPaymentMethod[];paymentCards?:{id?:number;card_number:string;card_holder:string;is_active?:boolean}[];cardHolder?:string;cardNumber?:string;serviceFee?:number;tax?:number;discount?:number;validateCoupon?:(code:string)=>Promise<{valid:boolean;discount:number;tax:number;serviceFee:number}>}){
 const [step,setStep]=useState(window.location.pathname==='/checkout-preview'&&new URLSearchParams(window.location.search).get('step')==='2'?2:1);
 const [celebrationKey,setCelebrationKey]=useState(0);
 const [exitConfirm,setExitConfirm]=useState(false);
 const stepRef=useRef(step);stepRef.current=step;
 const exitRef=useRef(false);exitRef.current=exitConfirm;
 const setCheckoutStep=(next:1|2|3)=>{window.history.replaceState({...window.history.state,dokanCheckoutStep:next},'',window.location.href);setStep(next);window.scrollTo?.(0,0)};
 const returnToStore=()=>{if(onBack){onBack();return}const pathname=window.location.pathname;window.location.assign(pathname.startsWith('/store/')?pathname:'/')};
 const backCheckout=()=>{if(step===3){setExitConfirm(true);return}if(step===2){setCheckoutStep(1);return}(onBack||(()=>window.history.back()))()};
 const [payment,setPayment]=useState<CheckoutPaymentMethod>(paymentMethods.includes('card')?'card':'cod');const [gatewayOpen,setGatewayOpen]=useState(false);const [installmentOpen,setInstallmentOpen]=useState(false);const [coupon,setCoupon]=useState('');const [receipt,setReceipt]=useState<string|null>(null);const [receiptName,setReceiptName]=useState('');const [receiptZoom,setReceiptZoom]=useState(false);const [notice,setNotice]=useState('');
 const normalizeCheckoutDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632)));
 const readTheme=()=>{const saved=localStorage.getItem('sc_theme');return saved==='dark'||(saved!=='light'&&document.documentElement.dataset.theme==='dark')};
 const [dark,setDark]=useState(readTheme);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light'},[dark]);
 useEffect(()=>{const sync=()=>setDark(readTheme());window.addEventListener('pageshow',sync);window.addEventListener('storage',sync);window.addEventListener('popstate',sync);window.addEventListener('dokan-theme-change',sync);return()=>{window.removeEventListener('pageshow',sync);window.removeEventListener('storage',sync);window.removeEventListener('popstate',sync);window.removeEventListener('dokan-theme-change',sync)}},[]);
 const [couponChecking,setCouponChecking]=useState(false);const [couponError,setCouponError]=useState('');const [quote,setQuote]=useState<{code:string;discount:number;tax:number;serviceFee:number}|null>(null);const couponApplied=!!quote&&quote.code===coupon.trim();const [form,setForm]=useState({recipientName:'',mobile:'',province:'',city:'',address:'',buildingNumber:'',unit:'',postalCode:''});const normalizedMobile=()=>normalizeCheckoutDigits(form.mobile).replace(/\D/g,'');const validMobile=()=>/^09\d{9}$/.test(normalizedMobile());
 const [birth,setBirth]=useState<{day:string;month:string;year:string}>({day:'',month:'',year:''});const [ship,setShip]=useState<number|null>(null);const [gift,setGift]=useState(false);const [club,setClub]=useState(false);
 type ProfileAddress={id:string;title:string;recipient:string;phone:string;address:string;postal:string;province:string;city:string;buildingNumber?:string|null;unit?:string|null};
 type SavedAddress={id:string;title:string;recipientName:string;mobile:string;province:string;city:string;address:string;buildingNumber:string;unit:string;postalCode:string};
 const [savedAddresses,setSavedAddresses]=useState<SavedAddress[]>([]);
 const addressSaveInFlight=useRef(false);
 const [addressSaving,setAddressSaving]=useState(false);
 const handleCheckoutAccountError=(reason:unknown,fallback:string)=>{
  if(reason instanceof CustomerApiError&&reason.status===401){
   const target=new URL(location.href);target.searchParams.set('cart','1');target.searchParams.set('checkout','1');
   sessionStorage.setItem('dokan_login_return_to',target.pathname+target.search+target.hash);clearCustomerSession();location.replace('/account');return;
  }
  setNotice(reason instanceof Error?reason.message:fallback);
 };
 const mapSavedAddress=(row:ProfileAddress):SavedAddress=>({id:String(row.id),title:row.title,recipientName:row.recipient,mobile:row.phone,province:row.province,city:row.city,...splitCustomerAddress(row.address,row.buildingNumber,row.unit),postalCode:row.postal});
 const [hasBirthday,setHasBirthday]=useState(false);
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
 useEffect(()=>{
  localStorage.removeItem('dokan_checkout_addresses_demo_v1');
  if(!customerSignedIn())return;
  let alive=true;
  customerRequest<ProfileAddress[]>('/addresses').then(rows=>{
   if(!alive)return;
   const mapped=rows.map(mapSavedAddress);
   setSavedAddresses(mapped);
   if(mapped.length)setAddressModal('choose');
  }).catch(reason=>{if(alive)handleCheckoutAccountError(reason,'نشانی‌های پروفایل دریافت نشدند.')});
  customerRequest<CustomerAccount>('').then(profile=>{
   if(!alive||!profile.birthdate)return;
   setHasBirthday(true);setBirth(profile.birthdate);setClub(true);
  }).catch(()=>{});
  return()=>{alive=false};
 },[]);
 const advance=()=>setCheckoutStep(2);
 const saveAddress=async()=>{
  if(addressSaveInFlight.current)return;
  if(!validMobile()){setNotice('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.');return}
  const title=addressTitle.trim();
  if(!title){setNotice('لطفاً عنوان نشانی را وارد کنید.');return}
  if(!/^\d{10}$/.test(normalizeCheckoutDigits(form.postalCode))){
   setNotice('برای ذخیره نشانی در پروفایل، کد پستی ۱۰ رقمی را وارد کنید.');
   return;
  }
  const parts=splitCustomerAddress(form.address,form.buildingNumber,form.unit);
  addressSaveInFlight.current=true;setAddressSaving(true);
  try{
   const saved=await customerRequest<ProfileAddress>('/addresses',{method:'PUT',body:JSON.stringify({title,recipient:form.recipientName,phone:normalizeCheckoutDigits(form.mobile).replace(/\D/g,''),...parts,postal:normalizeCheckoutDigits(form.postalCode),province:form.province,city:form.city})});
   if(saved?.id){const mapped=mapSavedAddress(saved);setSavedAddresses(rows=>[mapped,...rows.filter(row=>row.id!==mapped.id)])}
   setAddressModal(null);setNotice('');advance();
  }catch(reason){handleCheckoutAccountError(reason,'ذخیره نشانی در پروفایل انجام نشد.')}
  finally{addressSaveInFlight.current=false;setAddressSaving(false)}
 };
 const deleteAddress=async(id:string)=>{
  try{await customerRequest('/addresses/'+encodeURIComponent(id),{method:'DELETE'});setSavedAddresses(current=>current.filter(row=>row.id!==id));setPendingDelete(null)}
  catch(reason){handleCheckoutAccountError(reason,'حذف نشانی انجام نشد؛ دوباره تلاش کنید.')}
 };
 const addressIcon=(title:string)=>title==='خانه'?<House size={20}/>:title==='محل کار'?<Building2 size={20}/>:<MapPin size={20}/>;
 const selectAddress=(a:SavedAddress)=>{setForm({recipientName:a.recipientName,mobile:a.mobile,province:a.province,city:a.city,address:a.address,buildingNumber:a.buildingNumber,unit:a.unit,postalCode:a.postalCode||''});setAddressModal(null);setNotice('')};
 const completeAddress=()=>{const parts=splitCustomerAddress(form.address,form.buildingNumber,form.unit);if(savedAddresses.some(a=>a.recipientName===form.recipientName&&a.mobile===form.mobile&&a.province===form.province&&a.city===form.city&&a.address===parts.address&&a.buildingNumber===parts.buildingNumber&&a.unit===parts.unit&&a.postalCode===normalizeCheckoutDigits(form.postalCode))){advance();return}if(!postalRequired&&!normalizeCheckoutDigits(form.postalCode)){advance();return}setAddressModal('save')};
 const update=(key:keyof typeof form,value:string|boolean)=>setForm(f=>({...f,[key]:value}));
 useEffect(()=>{setShip(current=>shipping.length&&(current===null||!shipping.some(option=>option.id===current))?shipping[0].id:current)},[shipping]);
 const selectedShipping=shipping.find(s=>s.id===ship);
 const postalRequired=selectedShipping?.requires_postal_code!==false;
 const submit=(e:FormEvent)=>{e.preventDefault();const labels:{[key:string]:string}={recipientName:'نام و نام خانوادگی',mobile:'شماره موبایل',province:'استان',city:'شهر',address:'نشانی پستی'};for(const [key,label] of Object.entries(labels)){if(!form[key as keyof typeof form].trim()){setNotice(`لطفاً ${label} را وارد کنید.`);return}}if(!validMobile()){setNotice('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.');return}if(postalRequired&&!/^[0-9۰-۹٠-٩]{10}$/.test(form.postalCode)){setNotice('لطفا کد پستی ۱۰ رقمی را وارد کنید.');return}if(ship===null){setNotice('لطفاً روش ارسال را انتخاب کنید.');return}setNotice('');completeAddress();};
 const validBirth=()=>{const d=Number(birth.day),m=Number(birth.month),y=Number(birth.year);if(!/^\d{4}$/.test(birth.year)||y<1200||y>1600||m<1||m>12||d<1||d>(m<=6?31:m<=11?30:30))return false;if(m===12&&d===30){const a=y-474,b=474+(a%2820+2820)%2820;return ((b+38)*682)%2816<682}return true};
 const copyText=async(value:string)=>{const text=String(value||'').trim();if(!text){setNotice('اطلاعاتی برای کپی وجود ندارد.');return}try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text)}else{throw new Error('clipboard unavailable')}setNotice('با موفقیت ذخیره شد.')}catch{try{const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();const copied=document.execCommand('copy');area.remove();setNotice(copied?'با موفقیت ذخیره شد.':'کپی انجام نشد.')}catch{setNotice('کپی انجام نشد.')}}};
 const money=(n:number)=>n.toLocaleString('fa-IR')+' تومان';
 const subtotal=items.reduce((sum,item)=>sum+item.price*item.quantity,0);const shippingPrice=shipping.find(s=>s.id===ship)?.price||0;const giftPrice=giftWrapEnabled&&gift?giftWrapPrice:0;const appliedDiscount=couponApplied?quote!.discount:0;const appliedTax=couponApplied?quote!.tax:tax;const appliedServiceFee=couponApplied?quote!.serviceFee:serviceFee;const total=Math.max(0,subtotal+shippingPrice+giftPrice+appliedServiceFee+appliedTax-appliedDiscount);
 useEffect(()=>{const code=coupon.trim();setQuote(null);setCouponError('');setCouponChecking(!!code&&!!validateCoupon);if(!code||!validateCoupon)return;let cancelled=false;const timer=window.setTimeout(()=>{void validateCoupon(code).then(result=>{if(cancelled)return;if(result.valid&&[result.discount,result.tax,result.serviceFee].every(n=>Number.isFinite(n)&&n>=0))setQuote({code,discount:result.discount,tax:result.tax,serviceFee:result.serviceFee});else setCouponError('کد تخفیف معتبر نیست.')}).catch(error=>{if(!cancelled)setCouponError(error.message||'بررسی کد تخفیف انجام نشد.')}).finally(()=>{if(!cancelled)setCouponChecking(false)})},650);return()=>{cancelled=true;window.clearTimeout(timer)}},[coupon,validateCoupon]);
 const submitting=useRef(false);
 const requestKey=useRef<string|null>(null);
 const [orderId,setOrderId]=useState<string|null>(null);
 const [orderNumber,setOrderNumber]=useState<string|null>(null);
  const [savingOrder,setSavingOrder]=useState(false);
 const selectedReceipt=useRef<string|null>(null);
 const receiptSelection=useRef(0);
 const [receiptReading,setReceiptReading]=useState(false);
 useEffect(()=>()=>{receiptSelection.current++},[]);
 const clearReceipt=()=>{selectedReceipt.current=null;receiptSelection.current++;setReceiptReading(false);setReceipt(null);setReceiptName('');setReceiptZoom(false)};
 const uploadReceipt=(e:ChangeEvent<HTMLInputElement>)=>{
  const input=e.currentTarget,file=input.files?.[0];if(!file)return;
  if(file.size===0||file.size>5*1024*1024){setNotice('تصویر رسید باید بیشتر از صفر و کمتر از ۵ مگابایت باشد.');input.value='';return}
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setNotice('لطفاً یک تصویر JPG، PNG یا WEBP انتخاب کنید.');input.value='';return}
  clearReceipt();const selection=++receiptSelection.current;setReceiptReading(true);setNotice('');
  const reader=new FileReader();
  const fail=()=>{if(selection!==receiptSelection.current)return;setReceiptReading(false);setNotice('خواندن تصویر رسید انجام نشد؛ دوباره تصویر را انتخاب کنید.');input.value=''};
  reader.onerror=fail;reader.onabort=fail;
  reader.onload=()=>{
   if(selection!==receiptSelection.current)return;
   if(typeof reader.result!=='string'){fail();return;}
   const data=reader.result,preview=new Image();
   preview.onload=()=>{if(selection!==receiptSelection.current)return;selectedReceipt.current=data;setReceipt(data);setReceiptName(file.name);setReceiptReading(false);input.value=''};
   preview.onerror=fail;preview.src=data;
  };
  try{reader.readAsDataURL(file)}catch{fail()}
 };
 const submitOrder=async()=>{
  if(submitting.current||receiptReading)return;
  if(coupon.trim()&&!couponApplied){setNotice('کد تخفیف را بررسی یا حذف کنید.');return}
  if(!onContinue){setNotice('این صفحه پیش‌نمایش است.');return}
  if(!validMobile()){setNotice('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.');return}
  if(!selectedShipping){setNotice('روش ارسال را انتخاب کنید.');return}
  if(payment==='card'&&!selectedReceipt.current){setNotice('لطفاً تصویر رسید پرداخت را بارگذاری کنید.');return}
  submitting.current=true;setSavingOrder(true);setNotice('');
  try{
   const receipt=payment==='card'?selectedReceipt.current||undefined:undefined;
   const normalize=(text:string)=>text.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?1776:1632)));
   if(!requestKey.current){
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&0x0f)|0x40;
    bytes[8]=(bytes[8]&0x3f)|0x80;
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    requestKey.current=hex.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5');
   }
   const {postalCode,...delivery}=form;
   const result=await onContinue({...delivery,requestKey:requestKey.current,expectedTotal:total,mobile:normalize(form.mobile).replace(/\D/g,''),...(postalRequired?{postalCode:normalize(postalCode).replace(/\D/g,'')}:{}),address:formatCustomerAddress(form),shippingMethodId:selectedShipping.id,giftWrap:giftWrapEnabled&&gift,paymentMethod:payment,receipt,discountCode:couponApplied?coupon.trim():undefined});
   setOrderId(result.id);setOrderNumber(displayOrderNumber(result.id,result.publicId));setCelebrationKey(v=>v+1);setCheckoutStep(3);
  }catch(error){setNotice(error instanceof Error?error.message:'ثبت سفارش انجام نشد.')}
  finally{submitting.current=false;setSavingOrder(false)}
 };
 const methodList:CheckoutPaymentMethod[]=['card','cod'];const enabled=methodList.filter(m=>paymentMethods.includes(m));const methodLabel={card:'کارت به کارت',cod:'پرداخت هنگام تحویل',online:'درگاه پرداخت آنلاین',installments:'پرداخت اقساطی'};
 const renderCartHeader=(onAction:()=>void)=><ShopHeader theme={dark?'dark':'light'} action="close" showCheckoutCart onCart={onOpenCart||onBack||(()=>window.history.back())} onAction={onAction} onToggleTheme={()=>{const v=!dark;setDark(v);localStorage.setItem('sc_theme',v?'dark':'light');document.documentElement.dataset.theme=v?'dark':'light';window.dispatchEvent(new Event('dokan-theme-change'))}}/>;
 return <main id="dokan-checkout" className={'chco chsf-page '+(dark?'chco-dark':'')+(step===3?' dokan-checkout-complete':'')} dir="rtl">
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
    {orderNumber&&<p dir="ltr" className="chco-success-description">{orderNumber}</p>}<p className="chco-success-description">سفارش شما در انتظار بررسی و پردازش است.</p>
   </div>
   <div className="chco-success-bottom"><div className="chco-success-thanks"><Beer aria-hidden="true"/><span>با تشکر از اعتماد و همراهی شما</span></div><footer className="chco-footer"><button type="button" onClick={()=>{rememberStorefrontOrigin();window.location.assign('/account?view=orders&order='+encodeURIComponent(orderId||''))}}>مشاهده و بررسی سفارش</button></footer></div>
  </section>:step===1?<form className="chco-form" noValidate onSubmit={submit}>
   <div className="chco-two chco-contact-row">
    <label><span className="chco-recipient-title">نام و نام خانوادگی</span><input required autoComplete="name" value={form.recipientName} onChange={e=>update('recipientName',e.target.value)}/></label>
    <label>شماره موبایل<input required type="tel" inputMode="numeric" autoComplete="tel" pattern="09[0-9]{9}" minLength={11} maxLength={11} value={form.mobile} onChange={e=>update('mobile',normalizeCheckoutDigits(e.target.value).replace(/\D/g,'').slice(0,11))}/></label>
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
      {key:'service',label:'هزینه خدمات و بسته‌بندی',value:appliedServiceFee},
      ...(giftWrapEnabled?[{key:'gift',label:'بسته‌بندی هدیه',value:giftPrice}]:[]),
      {key:'tax',label:'مالیات و ارزش افزوده',value:appliedTax},
      ...(couponApplied?[{key:'discount',label:'کد تخفیف',value:-appliedDiscount}]:[])
    ].sort((a,b)=>Number(a.value===0)-Number(b.value===0)).map(row=><div className="chco-invoice-line" key={row.key}><span>{row.label}</span><strong>{money(row.value)}</strong></div>)}
    </div>
   <div className="chco-invoice-total chco-invoice-total-outside"><span>مبلغ قابل پرداخت</span><strong>{money(total)}</strong></div>


   {giftWrapEnabled&&<label className="chco-gift chco-gift-invoice"><Gift className="chco-gift-icon" size={20}/><span>بسته‌بندی هدیه</span><strong>{giftWrapPrice?money(giftWrapPrice):'رایگان'}</strong><input type="checkbox" checked={gift} onChange={e=>setGift(e.target.checked)}/></label>}
   <div className="chco-club-group">
    <label className="chco-gift chco-gift-invoice chco-club-toggle"><PartyPopper className="chco-club-icon" size={20}/><span>عضویت در باشگاه مشتریان</span><input type="checkbox" role="switch" aria-label="عضویت در باشگاه مشتریان" aria-expanded={club&&!hasBirthday} aria-controls="chco-club-fields" checked={club} onChange={e=>setClub(e.target.checked)}/></label>
    {club&&!hasBirthday&&<div id="chco-club-fields" className="chco-club-fields"><div className="chco-birth"><label><span className="chco-sr-only">روز تولد</span><input aria-label="روز تولد" inputMode="numeric" placeholder="روز تولد" maxLength={2} value={birth.day} onChange={e=>setBirth(v=>({...v,day:e.target.value.replace(/\D/g,'')}))}/></label><label><span className="chco-sr-only">ماه تولد</span><input aria-label="ماه تولد" inputMode="numeric" placeholder="ماه تولد" maxLength={2} value={birth.month} onChange={e=>setBirth(v=>({...v,month:e.target.value.replace(/\D/g,'')}))}/></label><label><span className="chco-sr-only">سال تولد شمسی</span><input aria-label="سال تولد شمسی" inputMode="numeric" placeholder="سال تولد" maxLength={4} value={birth.year} onChange={e=>setBirth(v=>({...v,year:e.target.value.replace(/\D/g,'')}))}/></label></div></div>}
   </div>
   <h3 className="chco-section-title"><Wallet size={17}/>روش پرداخت</h3>
   {enabled.length?<div className="chco-payment-grid">{enabled.map(method=><button type="button" key={method} className={'chco-payment-choice '+(payment===method?'selected':'')} onClick={()=>setPayment(method)}><span className="chco-radio">{payment===method&&<Check size={14}/>}</span><span>{methodLabel[method]}</span><CreditCard size={18}/></button>)}</div>:<p className="chco-note">روش پرداخت فعالی برای این فروشگاه وجود ندارد.</p>}
   {payment==='online'&&enabled.includes('online')&&<><button className="chco-select" onClick={()=>setGatewayOpen(v=>!v)} type="button">انتخاب درگاه پرداخت <ChevronDown size={18}/></button>{gatewayOpen&&<p className="chco-note">درگاه‌های فعال فروشگاه پس از اتصال به تنظیمات فروشنده نمایش داده می‌شوند.</p>}</>}
   {payment==='installments'&&enabled.includes('installments')&&<><button className="chco-select" onClick={()=>setInstallmentOpen(v=>!v)} type="button">انتخاب طرح اقساط <ChevronDown size={18}/></button>{installmentOpen&&<p className="chco-note">طرح‌های اقساط فعال فروشگاه پس از اتصال نمایش داده می‌شوند.</p>}</>}
   <div className={"chco-coupon-card "+(couponApplied?"chco-coupon-valid":"")+(couponError?" dokan-coupon-error":"")}><div className="chco-coupon-field"><input value={coupon} onChange={e=>setCoupon(e.target.value)} aria-label="کد تخفیف" aria-invalid={!!couponError} aria-describedby={couponError?"dokan-coupon-error":undefined} placeholder="کد تخفیف خود را وارد نمایید!"/><span className="chco-coupon-status" aria-live="polite">{couponApplied?<Check size={19} aria-label="کد معتبر"/>:couponChecking?<span className="chco-coupon-spinner" aria-label="در حال بررسی"/>:null}</span></div>{couponError&&<small id="dokan-coupon-error" className="chco-coupon-note" role="alert">{couponError}</small>}</div>
   {payment==='card'&&enabled.includes('card')&&<>
    <div className="chco-bank-accounts">{(paymentCards.length?paymentCards.filter(account=>account.is_active!==false):cardNumber?[{card_holder:cardHolder,card_number:cardNumber}]:[]).map((account,i)=><div className="chco-bank-card" key={account.id??i}>
       <button type="button" className="chco-bank-holder" title="کپی نام دارنده حساب" onClick={()=>copyText(account.card_holder)}>{account.card_holder}</button>
       <button type="button" className="chco-bank-number" title="کپی شماره کارت" onClick={()=>copyText(account.card_number)}><span className="chco-card-digits" dir="ltr">{account.card_number.replace(/\s/g,'').replace(/(.{4})/g,'$1 ').trim()}</span></button>
     </div>)}</div><p className="chco-bank-hint"><Lightbulb size={14} aria-hidden="true"/>با لمس نام دارنده یا شماره کارت، متن کپی می‌شود.</p>
    {payment==='card'&&enabled.includes('card')&&<div className="chco-receipt-group"><label className="chco-receipt-upload"><Upload size={18}/> {receiptReading?'در حال خواندن تصویر…':receipt?'تغییر تصویر رسید':'بارگذاری تصویر رسید'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={receiptReading} onChange={uploadReceipt}/></label>{receipt&&<div className="chco-receipt"><button type="button" className="chco-receipt-thumb" onClick={()=>setReceiptZoom(true)}><img src={receipt} alt="تصویر رسید بارگذاری‌شده"/><span>{receiptName}</span></button><button type="button" className="chco-receipt-delete" aria-label="حذف رسید" onClick={clearReceipt}><Trash2 size={16}/></button></div>}</div>}
   </>}
   <footer className="chco-footer chco-footer-two"><div className="chco-address-save-note"><p className="chco-address-heading-hint"><Lightbulb size={17} aria-hidden="true"/>{payment==='card'?'پس از تایید رسید پرداخت، سفارش شما نهایی میشود.':'مبلغ سفارش هنگام تحویل دریافت می‌شود.'}</p><button type="button" className="chco-address-skip" onClick={()=>setCheckoutStep(1)}><span>بازگشت</span></button></div><div className="chco-footer-actions"><button type="button" disabled={!enabled.length||savingOrder||receiptReading||couponChecking||!!(coupon.trim()&&!couponApplied)} onClick={()=>void submitOrder()}>ادامه و ثبت نهایی سفارش</button></div></footer>
   {receiptZoom&&receipt&&<div className="chco-lightbox" role="dialog" aria-modal="true" aria-label="نمایش رسید"><button type="button" onClick={()=>setReceiptZoom(false)} aria-label="بستن"><X size={25}/></button><img src={receipt} alt="رسید پرداخت"/></div>}
  </section>}
  {addressModal&&step===1&&<div className="chco-address-overlay" role="presentation"><section className={`chco-address-dialog ${addressModal==='choose'?'chco-address-dialog-choose':'chco-address-dialog-save'}`} role="dialog" aria-modal="true" aria-label={addressModal==='choose'?'انتخاب نشانی':'ذخیره نشانی'}>
   {addressModal==='choose'?<>{renderCartHeader(returnToStore)}<div className="chco-address-list">{savedAddresses.map(a=><article className="chco-address-item" key={a.id}><button className="chco-address-pick" type="button" onClick={()=>selectAddress(a)}><span className="chco-address-item-icon">{addressIcon(a.title)}</span><span className="chco-address-item-content"><strong>{a.title}</strong><span>{a.province}، {a.city}، {formatCustomerAddress(a)}</span></span></button><button className="chco-address-delete" type="button" aria-label={`حذف نشانی ${a.title}`} title="حذف نشانی" onClick={()=>setPendingDelete(a)}><Trash2 size={19}/></button></article>)}</div><div className="chco-address-bottom"><p className="chco-address-heading-hint"><Lightbulb size={17}/>نشانی موردنظرتان را انتخاب کنید یا نشانی تازه‌ای اضافه کنید.</p><button type="button" className="chco-address-primary" onClick={()=>{setForm({recipientName:'',mobile:'',province:'',city:'',address:'',buildingNumber:'',unit:'',postalCode:''});setAddressModal(null)}}>افزودن نشانی جدید</button></div></>:<>{renderCartHeader(()=>{setAddressModal(null);setNotice('')})}<div className="chco-address-presets">{['خانه','محل کار','سایر'].map(t=><button type="button" className={addressTitle===t?'active':''} key={t} onClick={()=>setAddressTitle(t)}><span>{t}</span></button>)}</div><input aria-label="عنوان نشانی" value={addressTitle} onChange={e=>setAddressTitle(e.target.value)}/><div className="chco-address-save-footer"><div className="chco-address-save-note"><p className="chco-address-heading-hint"><Lightbulb size={17}/>این نشانی با چه عنوانی ذخیره شود؟</p><button type="button" className="chco-address-skip" onClick={()=>{setAddressModal(null);advance()}}><span>رد کردن</span></button></div><div className="chco-address-save-actions"><button type="button" className="chco-address-primary" disabled={addressSaving} onClick={saveAddress}>{addressSaving?'در حال ذخیره…':'ذخیره نشانی'}</button></div></div></>}
  </section></div>}
  {exitConfirm&&<div className="chco-confirm-overlay" role="presentation"><section className="chco-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="chco-exit-title" aria-describedby="chco-exit-description"><span className="chco-confirm-icon"><AlertTriangle size={23}/></span><h2 id="chco-exit-title">بازگشت به فروشگاه</h2><p id="chco-exit-description">می‌خواهید از صفحه تأیید سفارش خارج شوید و به فروشگاه برگردید؟</p><div className="chco-confirm-actions"><button type="button" onClick={()=>setExitConfirm(false)}>ماندن در این صفحه</button><button type="button" className="chco-confirm-danger" onClick={returnToStore}>بازگشت به فروشگاه</button></div></section></div>}
  {pendingDelete&&<div className="chco-confirm-overlay" role="presentation"><section className="chco-confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="chco-confirm-title" aria-describedby="chco-confirm-description"><span className="chco-confirm-icon"><AlertTriangle size={23}/></span><h2 id="chco-confirm-title">حذف نشانی</h2><p id="chco-confirm-description">نشانی «{pendingDelete.title}» کاملاً حذف شود؟ این کار قابل بازگشت نیست.</p><div className="chco-confirm-actions"><button type="button" onClick={()=>setPendingDelete(null)}>انصراف</button><button type="button" className="chco-confirm-danger" onClick={()=>deleteAddress(pendingDelete.id)}>حذف نشانی</button></div></section></div>}
 </main>;
}
