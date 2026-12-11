import {useState} from 'react';
import {ArrowLeft,ArrowRight,Check,CreditCard,Store,X} from 'lucide-react';
import ShopHeader from '../storefront/ShopHeader';
import './seller-polish.css';

export default function SellerAccess({onDone,api,theme,onToggleTheme}:{onDone:(token:string)=>void;api:(path:string,options?:RequestInit)=>Promise<{token:string}>;theme:'light'|'dark';onToggleTheme:()=>void}){const[mode,setMode]=useState<'login'|'register'>('login');const[step,setStep]=useState(0);const[busy,setBusy]=useState(false);const[err,setErr]=useState('');const[f,setF]=useState<any>({username:'',password:'',storeName:'',slug:'',description:'',cardNumber:'',cardHolder:'',codEnabled:false,shippingName:'پست',shippingPrice:0,shippingTime:'۲ تا ۵ روز کاری'});const set=(k:string,v:string|number|boolean)=>setF((x:any)=>({...x,[k]:v}));const login=async()=>{if(busy||!f.username.trim()||!f.password)return;setBusy(true);setErr('');try{const x=await api('/auth/login',{method:'POST',body:JSON.stringify({username:f.username,password:f.password,referrerStoreId:Number(new URLSearchParams(location.search).get('ref')||sessionStorage.getItem('dokan_ref')||0)})});sessionStorage.removeItem('dokan_ref');onDone(x.token)}catch(e:any){setErr(e.message)}finally{setBusy(false)}};const register=async()=>{if(busy)return;setBusy(true);setErr('');try{const x=await api('/auth/register',{method:'POST',body:JSON.stringify({...f,promoCode:new URLSearchParams(location.search).get('promo')||sessionStorage.getItem('dokan_promo')||''})});onDone(x.token)}catch(e:any){setErr(e.message)}finally{setBusy(false)}};
  const labels=['مشخصات فروشگاه','روش پرداخت','روش ارسال','حساب فروشنده'];
  const valid=step===0?f.storeName.trim().length>=2&&f.slug.length>=3
    :step===1?((!f.cardNumber&&f.codEnabled)||(f.cardNumber.length===16&&Boolean(f.cardHolder.trim())))
    :step===2?f.shippingName.trim().length>=2&&f.shippingTime.trim()&&Number.isSafeInteger(f.shippingPrice)&&f.shippingPrice>=0
    :f.username.trim().length>=3&&f.password.length>=8;
  function changeMode(next:'login'|'register'){
    if(busy)return;
    setMode(next);setStep(0);setErr('');
  }
  return <div className="sellerAccess chsf-page" dir="rtl">
    <ShopHeader theme={theme} action="close" showBack={false} profileAsHome onToggleTheme={onToggleTheme}/>
    <main className="sellerAccessLayout">
      <section className="sellerAccessIntro">
        <Store size={28} aria-hidden="true"/>
        <h1>فروشگاه‌تان در دکان</h1>
        <p>وارد پنل فروشندگی شوید یا فروشگاه جدیدتان را بسازید.</p>
      </section>
      <section className="sellerAccessCard">
        <nav className="sellerAccessTabs" aria-label="حساب فروشنده">
          <button type="button" aria-pressed={mode==='login'} disabled={busy} onClick={()=>changeMode('login')}>ورود فروشنده</button>
          <button type="button" aria-pressed={mode==='register'} disabled={busy} onClick={()=>changeMode('register')}>ساخت فروشگاه</button>
        </nav>
        <form className="sellerAccessForm" onSubmit={event=>{
          event.preventDefault();
          if(mode==='login'){void login();return}
          if(!valid||busy)return;
          if(step<3){setStep(current=>current+1);setErr('')}else void register();
        }}>
          {mode==='login'?<>
            <label>نام کاربری<input dir="ltr" autoComplete="username" value={f.username} onChange={e=>set('username',e.target.value)} required/></label>
            <label>رمز عبور<input dir="ltr" type="password" autoComplete="current-password" value={f.password} onChange={e=>set('password',e.target.value)} required/></label>
          </>:<>
            <ol className="sellerAccessSteps" aria-label="مراحل ساخت فروشگاه">
              {labels.map((label,index)=><li key={label} aria-current={step===index?'step':undefined}>{label}</li>)}
            </ol>
{step===0&&<><label>نام فروشگاه<input value={f.storeName} onChange={e=>set('storeName',e.target.value)} placeholder="مثلاً مهتاب گالری"/></label><label>آدرس فروشگاه<div className="slugInput"><input dir="ltr" value={f.slug} onChange={e=>set('slug',e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,''))} placeholder="my-store"/></div></label><label>معرفی کوتاه <small>اختیاری</small><textarea value={f.description} onChange={e=>set('description',e.target.value)} placeholder="یک جمله کوتاه درباره فروشگاه شما"/></label></>}{step===1&&<><div className="softPanel"><CreditCard/><div><b>کارت‌به‌کارت</b></div></div><label>شماره کارت<input dir="ltr" inputMode="numeric" value={f.cardNumber} onChange={e=>set('cardNumber',e.target.value.replace(/\D/g,''))} placeholder="1234 1234 1234 1234"/></label><label>نام صاحب کارت<input value={f.cardHolder} onChange={e=>set('cardHolder',e.target.value)} placeholder="نام و نام خانوادگی"/></label><button type="button" className={'toggleRow '+(f.codEnabled?'on':'')} onClick={()=>set('codEnabled',!f.codEnabled)}><span><b>پرداخت در محل</b><small>مشتری هنگام تحویل پرداخت می‌کند</small></span><i></i></button></>}{step===2&&<><label>نام روش ارسال<input value={f.shippingName} onChange={e=>set('shippingName',e.target.value)} placeholder="پست پیشتاز"/></label><div className="twoCol"><label>هزینه ارسال<div className="suffix"><input type="number" min="0" value={f.shippingPrice} onChange={e=>set('shippingPrice',+e.target.value)}/><span>تومان</span></div></label><label>زمان تحویل<input value={f.shippingTime} onChange={e=>set('shippingTime',e.target.value)} placeholder="۲ تا ۵ روز کاری"/></label></div></>}{step===3&&<><label>نام کاربری<input dir="ltr" autoComplete="username" value={f.username} onChange={e=>set('username',e.target.value)} placeholder="نام کاربری"/></label><label>رمز عبور<input dir="ltr" type="password" autoComplete="new-password" value={f.password} onChange={e=>set('password',e.target.value)} placeholder="رمز عبور"/></label><div className="credentialRules"><span className={f.username.trim().length>=3?'ok':''}>{f.username.trim().length>=3?<Check size={15}/>:<X size={15}/>} نام کاربری حداقل ۳ کاراکتر</span><span className={f.password.length>=8?'ok':''}>{f.password.length>=8?<Check size={15}/>:<X size={15}/>} رمز عبور حداقل ۸ کاراکتر</span></div><div className="finishNote"><Store/><div><b>{f.storeName||'فروشگاه شما'}</b><span>نام کاربری و رمز را در جای امن یادداشت کنید؛ بازیابی حساب از طریق پشتیبانی انجام می‌شود.</span></div></div></>}
          </>}
          {err&&<div className="fieldErrorBox dismissible" role="alert"><span>{err}</span><button type="button" onClick={()=>setErr('')} aria-label="بستن پیام"><X size={16}/></button></div>}
          <div className="sellerAccessActions">
            {mode==='register'&&step>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setStep(current=>current-1);setErr('')}}><ArrowRight size={16}/>بازگشت</button>}
            <button type="submit" className="primary" disabled={busy||(mode==='login'?(!f.username.trim()||!f.password):!valid)}>
              {mode==='login'?(busy?'در حال ورود…':'ورود به داشبورد'):(busy?'در حال ساخت…':step===3?'ساخت فروشگاه':'ادامه')}<ArrowLeft size={16}/>
            </button>
          </div>
        </form>
      </section>
    </main>
  </div>;
}
