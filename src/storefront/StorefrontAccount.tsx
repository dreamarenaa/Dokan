import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Moon,Sun} from 'lucide-react';
import DokanLoader from '../DokanLoader';
import {persianBirthday,type PersianBirthday} from '../core/persian-birthday';
import StorefrontCustomerArea from './StorefrontCustomerArea';
import {clearCustomerSession, CustomerApiError, customerRequest, customerSignedIn, logoutCustomer, saveCustomerSession, type CustomerAccount} from './customer-session';
import './storefront-account.css';

const showcasePhotoBank=Array.from({length:48},(_,index)=>`/storefront-products/showcase-${String(index+1).padStart(2,'0')}.webp`);

const emptyBirth={day:'',month:'',year:''};
const toEnglishDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,char=>{
  const persian='۰۱۲۳۴۵۶۷۸۹',arabic='٠١٢٣٤٥٦٧٨٩';
  const p=persian.indexOf(char);
  return String(p>=0?p:arabic.indexOf(char));
});

export default function StorefrontAccount({onSellerLogin}:{onSellerLogin?:(token:string)=>void}={}){
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');
  const [photos]=useState(()=>{const shuffled=[...showcasePhotoBank];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}return shuffled.slice(0,12);});
  const [step,setStep]=useState<'phone'|'code'|'birthdate'>('phone');
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [birth,setBirth]=useState<PersianBirthday>(emptyBirth);
  const [account,setAccount]=useState<CustomerAccount|null>(null);
  const [checking,setChecking]=useState(customerSignedIn);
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
    if(!customerSignedIn())return;
    const controller=new AbortController();
    customerRequest<CustomerAccount>('',{signal:controller.signal})
      .then(profile=>{if(controller.signal.aborted)return;setAccount(profile);if(onSellerLogin){const current=localStorage.getItem('dokan_customer_token');if(current)onSellerLogin(current);return;}if(!profile.birthdate)setStep('birthdate');else returnAfterLogin()})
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
      const length=Number(result.codeLength);
      setCodeLength(Number.isInteger(length)&&length>=4&&length<=10?length:6);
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
      if(onSellerLogin){onSellerLogin(result.token);return;}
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
  if(onSellerLogin&&account)return <DokanLoader/>;
  if(account?.birthdate)return <StorefrontCustomerArea account={account} onAccountChange={saveAccount} onLogout={logout} theme={theme} onToggleTheme={toggleTheme}/>;

  return <main id="dokan-login" className={'chsf-page chacc-page'+(theme==='dark'?' chacc-dark':'')} dir="rtl">
    <section className="chacc-showcase" aria-hidden="true">
      {[0,1,2].map(column=><div className="chacc-column" key={column}><div className="chacc-track">
        {photos.filter((_,index)=>index%3===column).map(id=><article className="chacc-product" key={id}>
          <img src={id} loading="lazy" decoding="async" alt=""/>
        </article>)}
      </div></div>)}
    </section>
    <section className="chacc-auth-card" aria-label="حساب کاربری">
      <div className="chacc-form-top">
        <div className="chacc-appearance-actions">
          {step==='code'&&<button className="chacc-change-phone" type="button" disabled={busy} aria-label="بازگشت به مرحله قبل" onClick={()=>{setStep('phone');setError('')}}><ArrowRight size={18}/></button>}
          <button className="chacc-theme" type="button" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
        </div>
        <span className="chacc-brand"><img src={theme==='dark'?'/account-night.svg':'/account-light.svg'} alt="دکان"/></span>
      </div>
      <div className="chacc-login-copy"><h4 className="chacc-tagline" dir="ltr">One ecosystem to help your life grow.</h4></div>
      {error&&<p className="chacc-notice" role="alert">{error}</p>}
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
