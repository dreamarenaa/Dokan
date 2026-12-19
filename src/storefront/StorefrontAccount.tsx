import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,Moon,Sun} from 'lucide-react';
import DokanLoader from '../DokanLoader';
import {persianBirthday,type PersianBirthday} from '../core/persian-birthday';
import StorefrontCustomerArea from './StorefrontCustomerArea';
import {clearCustomerSession, CustomerApiError, customerRequest, customerSignedIn, logoutCustomer, saveCustomerSession, type CustomerAccount} from './customer-session';
import './storefront-account.css';

const showcasePhotoBank = Array.from({length:10}, (_, index) =>
  '/account-showcase/' + String(index + 1).padStart(2, '0') + '.jpg?v=products-10'
);

export function AccountShowcase(){
  const [showcasePhotos]=useState(()=>{
    let batch=0;
    try{
      const saved=Number(localStorage.getItem('dokan_account_photo_batch')||'0');
      batch=Number.isFinite(saved)?Math.abs(Math.trunc(saved))%showcasePhotoBank.length:0;
      localStorage.setItem('dokan_account_photo_batch',String((batch+1)%showcasePhotoBank.length));
    }catch{}
    return [...showcasePhotoBank.slice(batch), ...showcasePhotoBank.slice(0,batch)];
  });
  const [showcasePaused,setShowcasePaused]=useState(false);
  const columns=useMemo(()=>[0,1,2].map(column=>{
    const selected=showcasePhotos.filter((_,index)=>index%3===column);
    const base=Array.from({length:4},()=>selected).flat();
    return [...base,...base].map((image,index)=>({image,size:index%6}));
  }),[showcasePhotos]);

  return (
    <section onClick={()=>setShowcasePaused(value=>!value)} className={'chacc-showcase'+(showcasePaused?' chacc-paused':'')} aria-label="محصولات فروشگاه‌ها" aria-hidden="true">
      {columns.map((items,column)=><div className={'chacc-column chacc-column-'+column} key={column}>
        <div className="chacc-track">{items.map(({image,size},index)=>
          <article className={"chacc-product chacc-product-size-"+size} key={image+'-'+index}>
            <img src={image} loading="eager" decoding="async" alt="محصول منتخب"/>
          </article>
        )}</div>
      </div>)}
    </section>
  );
}

const emptyBirth={day:'',month:'',year:''};
const toEnglishDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,char=>{
  const persian='۰۱۲۳۴۵۶۷۸۹',arabic='٠١٢٣٤٥٦٧٨٩';
  const p=persian.indexOf(char);
  return String(p>=0?p:arabic.indexOf(char));
});

export default function StorefrontAccount({onSeller}:{onSeller?:(token:string)=>void}={}){
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');

  const [step,setStep]=useState<'phone'|'code'|'birthdate'>('phone');
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [birth,setBirth]=useState<PersianBirthday>(emptyBirth);
  const [account,setAccount]=useState<CustomerAccount|null>(null);
  const [checking,setChecking]=useState(()=>!onSeller && customerSignedIn());
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef(false);
  const [codeLength,setCodeLength]=useState(6);
  const toggleTheme=()=>setTheme(value=>value==='dark'?'light':'dark');

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
  },[theme]);

  useEffect(()=>{
    if(onSeller || !customerSignedIn())return;
    const controller=new AbortController();
    customerRequest<CustomerAccount>('',{signal:controller.signal})
      .then(profile=>{setAccount(profile);if(!profile.birthdate)setStep('birthdate')})
      .catch(reason=>{
        if(controller.signal.aborted)return;
        if(reason instanceof CustomerApiError && reason.status===401)clearCustomerSession();
        else setError(reason.message);
      }).finally(()=>{if(!controller.signal.aborted)setChecking(false)});
    return()=>controller.abort();
  },[]);

  const submitPhone=async (phoneValue:string)=>{
    if(pending.current)return;
    if(!/^09\d{9}$/.test(phoneValue)){setError('شماره تماس معتبر وارد کنید.');return}
    pending.current=true;setBusy(true);setError('');
    try {
      const result=await customerRequest<{codeLength:number}>('/start',{method:'POST',body:JSON.stringify({phone:phoneValue})});
      setCodeLength(result.codeLength===4?4:6);
      setCode('');setStep('code');
    } catch (reason) {setError(reason.message)}
    finally {pending.current=false;setBusy(false)}
  };
  const returnAfterLogin=()=>{
    const requested=sessionStorage.getItem('dokan_login_return_to');
    sessionStorage.removeItem('dokan_login_return_to');
    if(requested?.startsWith('/') && !requested.startsWith('//') && !requested.includes('\\') && !requested.startsWith('/account'))window.location.replace(requested);
    else if(window.location.pathname!=='/account')window.location.replace('/account');
  };
  const verifyCode=async (value:string)=>{
    if(pending.current || value.length!==codeLength)return;
    pending.current=true;setBusy(true);setError('');
    try {
      const result=await customerRequest<{token:string;account:CustomerAccount}>('/verify',{method:'POST',body:JSON.stringify({phone,code:value})});
      saveCustomerSession(result.token);setAccount(result.account);
      if(onSeller)return;
      if(result.account.birthdate)returnAfterLogin();
      else setStep('birthdate');
    } catch (reason) {setError(reason.message)}
    finally {pending.current=false;setBusy(false)}
  };
  const saveAccount=async (next:CustomerAccount)=>{
    const profile=await customerRequest<CustomerAccount>('',{method:'PATCH',body:JSON.stringify(next)});
    setAccount(profile);
    return profile;
  };
  const finishSignup=async (value:PersianBirthday)=>{
    if(pending.current || !account)return;
    if(!persianBirthday(value)){setError('تاریخ تولد شمسی را کامل و درست وارد کنید.');return}
    pending.current=true;setBusy(true);setError('');
    try {await saveAccount({...account,birthdate:value});returnAfterLogin()}
    catch (reason) {setError(reason.message)}
    finally {pending.current=false;setBusy(false)}
  };
  const updateBirth=(part:keyof PersianBirthday,raw:string)=>{
    const value=toEnglishDigits(raw).replace(/\D/g,'').slice(0,part==='year'?4:2);
    const next={...birth,[part]:value};
    setBirth(next);
    if(next.day&&next.month&&next.year.length===4)void finishSignup(next);
    if(value.length===2 && part!=='year')document.getElementById('chacc-birth-'+(part==='day'?'month':'year'))?.focus();
  };
  const logout=async ()=>{
    await logoutCustomer();
    setAccount(null);setPhone('');setCode('');setBirth(emptyBirth);setStep('phone');setError('');
  };

  if(checking)return <DokanLoader/>;
  if(account && onSeller)return <SellerSetup onSeller={onSeller} theme={theme}/>;
  if(account?.birthdate)return <StorefrontCustomerArea account={account} onAccountChange={saveAccount} onLogout={logout} theme={theme} onToggleTheme={toggleTheme}/>;

  return <main className={'chsf-page chacc-page'+(theme==='dark'?' chacc-dark':'')} dir="rtl">
    <AccountShowcase/>
    <section className="chacc-auth-card" aria-label="حساب کاربری">
      <div className="chacc-form-top">
        <div className="chacc-appearance-actions">
          {step==='code'&&<button className="chacc-change-phone" type="button" disabled={busy} aria-label="بازگشت به مرحله قبل" onClick={()=>{setStep('phone');setError('')}}><ArrowRight size={18}/></button>}
          <button className="chacc-theme" type="button" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
        </div>
        <a className="chacc-brand" href="/" aria-label="دکان، صفحه اصلی"><img src={theme==='dark'?'/account-night.svg':'/account-light.svg'} alt="دکان"/></a>
      </div>
      <div className="chacc-login-copy"><h4 className="chacc-tagline" dir="ltr">One ecosystem to help your life grow.</h4></div>
      {error&&<p className="chacc-field-hint" aria-live="polite">{error}</p>}
      {step==='phone'&&<form className="chacc-form" onSubmit={event=>{event.preventDefault();void submitPhone(phone)}}>
        <label htmlFor="chacc-phone">شماره تماس خود را برای دریافت کد ورود وارد نمایید.</label>
        <input className="chacc-phone-input" id="chacc-phone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={phone} maxLength={11} disabled={busy} onChange={event=>{const value=toEnglishDigits(event.target.value).replace(/\D/g,'').slice(0,11);setPhone(value);if(value.length===11)void submitPhone(value)}}/>
      </form>}
      {step==='code'&&<form className="chacc-form" onSubmit={event=>{event.preventDefault();void verifyCode(code)}}>
        <label htmlFor="chacc-code">کد ارسال شده به شماره <b dir="ltr">{phone}</b></label>
        <input className="chacc-code-input" id="chacc-code" autoFocus inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} maxLength={codeLength} disabled={busy} onChange={event=>{const value=toEnglishDigits(event.target.value).replace(/\D/g,'').slice(0,codeLength);setCode(value);if(value.length===codeLength)void verifyCode(value)}}/>
      </form>}
      {step==='birthdate'&&<form className="chacc-form chacc-birth-form" onSubmit={event=>{event.preventDefault();void finishSignup(birth)}}>
        <label className="chacc-birth-title">تاریخ تولد شمسی خود را وارد کنید</label>
        <div className="chacc-birth-fields">
          <label><input placeholder="01" className="chacc-birth-input" id="chacc-birth-day" inputMode="numeric" autoFocus autoComplete="bday-day" aria-label="روز تولد" maxLength={2} enterKeyHint="next" value={birth.day} onChange={event=>updateBirth('day',event.target.value)}/></label>
          <label><input placeholder="01" className="chacc-birth-input" id="chacc-birth-month" inputMode="numeric" autoComplete="bday-month" aria-label="ماه تولد" maxLength={2} enterKeyHint="next" value={birth.month} onChange={event=>updateBirth('month',event.target.value)}/></label>
          <label><input placeholder="1345" className="chacc-birth-input" id="chacc-birth-year" inputMode="numeric" autoComplete="bday-year" aria-label="سال تولد شمسی" maxLength={4} enterKeyHint="done" value={birth.year} onChange={event=>updateBirth('year',event.target.value)}/></label>
        </div>
      </form>}
    </section>
  </main>;
}

type SellerPhoto = 'logo' | 'cover';
type SellerSession = {token:string;storeId:number};

function SellerSetup({onSeller,theme}:{onSeller:(token:string)=>void;theme:string}){
  const [checking,setChecking]=useState(true);
  const [name,setName]=useState('');
  const [slug,setSlug]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [session,setSession]=useState<SellerSession|null>(null);
  const [photos,setPhotos]=useState<Partial<Record<SellerPhoto,File>>>({});
  const started=useRef(false);
  const check=async()=>{
    setChecking(true);
    setError('');
    try {
      const result=await customerRequest<{token?:string;needsStore?:boolean}>('/seller-entry',{method:'POST',body:'{}'});
      if(result.token)onSeller(result.token);
      else if(result.needsStore)setChecking(false);
      else throw Error('پاسخ ورود معتبر نیست.');
    }catch(e){setError((e as Error).message)}
  };
  useEffect(()=>{
    if(started.current)return;
    started.current=true;
    void check();
  },[]);
  const save=async()=>{
    if(busy)return;
    setBusy(true);
    setError('');
    try{
      const current=session||await customerRequest<SellerSession>('/seller-entry',{
        method:'POST',body:JSON.stringify({name:name.trim(),slug})
      });
      setSession(current);
      for(const kind of ['cover','logo'] as const){
        const file=photos[kind];
        if(!file)continue;
        const body=new FormData();
        body.append('storeId',String(current.storeId));
        body.append('image',file);
        const response=await fetch('/api/seller/store/media/'+kind,{
          method:'POST',headers:{Authorization:'Bearer '+current.token},body
        });
        if(!response.ok)throw Error('فروشگاه ساخته شد. بارگذاری '+(kind==='cover'?'کاور':'لوگو')+' انجام نشد. تصویر را تغییر دهید یا دوباره تلاش کنید.');
      }
      onSeller(current.token);
    }catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  };
  if(checking)return error?<main dir="rtl"><p>{error}</p><button onClick={check}>تلاش دوباره</button></main>:<DokanLoader/>;
  return <main className={'chsf-page seller-first-store'+(theme==='dark'?' chacc-dark':'')} dir="rtl">
    <form className="pageSection storeSettingsPage" onSubmit={event=>{event.preventDefault();void save()}}>
      <h1>فروشگاه من</h1>
      <div className="storeIdentityMedia">
        {(['cover','logo'] as const).map(kind=><SellerPhotoField key={kind} kind={kind} file={photos[kind]}
          disabled={busy} onChange={file=>setPhotos(previous=>({...previous,[kind]:file}))}/>)}
      </div>
      <label>نام فروشگاه
        <input required minLength={2} maxLength={100} disabled={busy||!!session} value={name}
          placeholder="مثلاً گالری مهتاب" onChange={e=>setName(e.target.value)}/>
      </label>
      <label>آدرس فروشگاه (اختیاری)
        <input dir="ltr" disabled={busy||!!session} minLength={3} maxLength={60}
          placeholder="mahtab" value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,''))}/>
      </label>
      <small>{slug?'dokan.one/store/'+slug:'اگر خالی بگذارید، دکان برایتان آدرس می‌سازد.'}</small>
      {error&&<p aria-live="polite">{error}</p>}
      <button className="primary" disabled={busy||name.trim().length<2}>{busy?'در حال ذخیره…':session?'تلاش دوباره':'ذخیره و ورود به پنل'}</button>
      {session&&error&&<button type="button" onClick={()=>onSeller(session.token)}>ادامه بدون عکس</button>}
    </form>
  </main>;
}

function SellerPhotoField({kind,file,disabled,onChange}:{
  kind:SellerPhoto;file?:File;disabled:boolean;onChange:(file:File)=>void
}){
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    if(!file)return;
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <label className={'seller-first-photo '+kind}>
    {preview?<img src={preview} alt={kind==='cover'?'کاور':'لوگو'}/>:kind==='cover'?'+ عکس کاور':'+ لوگو'}
    <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled}
      onChange={e=>{const selected=e.target.files?.[0];if(selected)onChange(selected)}}/>
  </label>;
}
