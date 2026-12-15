import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,Moon,Sun} from 'lucide-react';
import DokanLoader from '../DokanLoader';
import {persianBirthday,type PersianBirthday} from '../core/persian-birthday';
import StorefrontCustomerArea from './StorefrontCustomerArea';
import {clearCustomerSession, CustomerApiError, customerRequest, customerSignedIn, logoutCustomer, saveCustomerSession, type CustomerAccount} from './customer-session';
import './storefront-account.css';

const showcasePhotoBank=["1542291026-7eec264c27ff","1523275335684-37898b6baf30","1505740420928-5e560c06d30e","1526170375885-4d8ecf77b99f","1511499767150-a48a237f0083","1521572163474-6864f9cf17ab","1548036328-c9fa89d128fa","1585386959984-a4155224a1ad","1543163521-1bf539c55dd2","1591047139829-d91aecb6caea","1553062407-98eeb64c6a62","1700407592504-f4de855d559a","1656944227480-98180d2a5155","1726133731483-d4b8bcabeb43","1621610208303-58825c5fb81f","1732605559386-bc59426d1b16","1713425886143-6ea8c776bf2d","1608256246200-53e635b5b65f","1770217613980-75974d128acc","1491933382434-500287f9b54b","1642005600744-545f6fa6773c","1522312346375-d1a52e2b99b3","1508685096489-7aacd43bd3b1","1572635196237-14b3f281503f","1546868871-7041f2a55e12","1599643478518-a784e5dc4c8f","1594035910387-fea47794261f","1592945403244-b3fbafd7f539","1583394838336-acd977736f90","1484704849700-f032a568e944","1546435770-a3e426bf472b","1531297484001-80022131f5a1","1517336714731-489689fd1ca8","1496181133206-80ce9b88a853","1511707171634-5f897ff02aa9","1523206489230-c012c64b2b48","1546054454-aa26e2b734c7","1498049794561-7780e7231661","1535632066927-ab7c9ab60908","1611652022419-a9419f74343d","1515562141207-7a88fb7ce338","1584917865442-de89df76afd3","1590874103328-eac38a683ce7","1525966222134-fcfa99b8ae77","1495555961986-6d4c1ecb7be3","1539185441755-769473a23570","1552346154-21d32810aba3","1505740420928-5e560c06d30e"].map(id=>`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&h=1600&q=85`);

export function AccountShowcase(){
  const [showcasePhotos]=useState(()=>{
    let batch=0;
    try{
      const saved=Number(localStorage.getItem('dokan_account_photo_batch')||'0');
      batch=Number.isFinite(saved)?((saved%4)+4)%4:0;
      localStorage.setItem('dokan_account_photo_batch',String((batch+1)%4));
    }catch{}
    return showcasePhotoBank.slice(batch*12,(batch+1)*12);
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
            <img src={image} loading="lazy" decoding="async" alt="محصول منتخب" onError={event=>{
              const img=event.currentTarget;
              if(img.dataset.localFallback)return;
              img.dataset.localFallback='true';
              const slot=1+showcasePhotoBank.indexOf(image)%10;
              img.src='/account-showcase/'+String(slot).padStart(2,'0')+'.jpg';
            }}/>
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

export default function StorefrontAccount(){
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');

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
