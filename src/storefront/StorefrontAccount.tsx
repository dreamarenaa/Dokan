import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {ArrowRight,Moon,Sun} from 'lucide-react';
import StorefrontCustomerArea from './StorefrontCustomerArea';
import './storefront-account.css';

type Account={phone:string;name:string;birthdate?:string};

const toEnglishDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,char=>{
  const persian='۰۱۲۳۴۵۶۷۸۹',arabic='٠١٢٣٤٥٦٧٨٩';
  const p=persian.indexOf(char);
  return String(p>=0?p:arabic.indexOf(char));
});
const readProfiles=():Record<string,Account>=>{
  try{return JSON.parse(localStorage.getItem('dokan_demo_customer_profiles')||'{}')}catch{return {}}
};
const showcasePhotoBank=["1542291026-7eec264c27ff","1523275335684-37898b6baf30","1505740420928-5e560c06d30e","1526170375885-4d8ecf77b99f","1511499767150-a48a237f0083","1521572163474-6864f9cf17ab","1548036328-c9fa89d128fa","1585386959984-a4155224a1ad","1543163521-1bf539c55dd2","1591047139829-d91aecb6caea","1553062407-98eeb64c6a62","1700407592504-f4de855d559a","1656944227480-98180d2a5155","1726133731483-d4b8bcabeb43","1621610208303-58825c5fb81f","1732605559386-bc59426d1b16","1713425886143-6ea8c776bf2d","1608256246200-53e635b5b65f","1770217613980-75974d128acc","1491933382434-500287f9b54b","1642005600744-545f6fa6773c","1522312346375-d1a52e2b99b3","1508685096489-7aacd43bd3b1","1572635196237-14b3f281503f","1546868871-7041f2a55e12","1599643478518-a784e5dc4c8f","1594035910387-fea47794261f","1592945403244-b3fbafd7f539","1583394838336-acd977736f90","1484704849700-f032a568e944","1546435770-a3e426bf472b","1531297484001-80022131f5a1","1517336714731-489689fd1ca8","1496181133206-80ce9b88a853","1511707171634-5f897ff02aa9","1523206489230-c012c64b2b48","1546054454-aa26e2b734c7","1498049794561-7780e7231661","1535632066927-ab7c9ab60908","1611652022419-a9419f74343d","1515562141207-7a88fb7ce338","1584917865442-de89df76afd3","1590874103328-eac38a683ce7","1525966222134-fcfa99b8ae77","1495555961986-6d4c1ecb7be3","1539185441755-769473a23570","1552346154-21d32810aba3","1505740420928-5e560c06d30e"].map(id=>`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&h=1600&q=85`);

export default function StorefrontAccount(){
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');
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
  const [step,setStep]=useState<'phone'|'code'|'name'|'birthdate'>('phone');
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [name,setName]=useState('');
  const [birth,setBirth]=useState({day:'',month:'',year:''});
  const [error,setError]=useState('');
  const [account,setAccount]=useState<Account|null>(()=>{const active=localStorage.getItem('dokan_demo_customer_phone');return active?readProfiles()[active]||null:null});

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
  },[theme]);

  const columns=useMemo(()=>[0,1,2].map(column=>{
    const selected=showcasePhotos.filter((_,index)=>index%3===column);
    const base=Array.from({length:4},()=>selected).flat();
    return [...base,...base].map((image,index)=>({image,size:index%6}));
  }),[showcasePhotos]);

  const submitPhone=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const clean=toEnglishDigits(phone).replace(/[^0-9]/g,'').slice(0,11);
    const valid=clean.length===11&&clean.startsWith('09');
    if(!valid){setError('شماره باید ۱۱ رقم باشد و با ۰۹ شروع شود.');return}
    setPhone(clean);setCode('');setError('');setStep('code');
  };
  const verifyCode=(value:string)=>{
    if(toEnglishDigits(value).trim()!=='1234'){setError('');return}
    const profiles=readProfiles();
    const existing=profiles[phone];
    if(existing){
      localStorage.setItem('dokan_demo_customer_phone',phone);
      if(existing.birthdate){localStorage.setItem('dokan_checkout_birth_demo_v1',existing.birthdate);setAccount(existing);setError('');returnAfterLogin();return}
      setName(existing.name);setStep('birthdate');setError('');return;
    }
    setError('');setStep('name');
  };
  const submitName=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const clean=name.trim();
    if(clean.length<2){setError('نام و نام خانوادگی را وارد کنید.');return}
    setName(clean);setError('');setStep('birthdate');
  };
  const validBirth=(value:{day:string;month:string;year:string})=>{
    const d=Number(value.day),m=Number(value.month),y=Number(value.year);
    if(!/^\d{4}$/.test(value.year)||y<1200||y>1600||m<1||m>12||d<1||d>(m<=6?31:m<=11?30:30))return false;
    if(m===12&&d===30){const a=y-474,b=474+(a%2820+2820)%2820;return ((b+38)*682)%2816<682}
    return true;
  };
  const finishSignup=(value:{day:string;month:string;year:string})=>{
    if(!validBirth(value)){setError('تاریخ تولد شمسی را درست وارد کنید.');return}
    const birthdate=JSON.stringify(value);
    const profile={phone,name:name.trim()||readProfiles()[phone]?.name||'',birthdate};
    const profiles=readProfiles();profiles[phone]=profile;
    localStorage.setItem('dokan_demo_customer_profiles',JSON.stringify(profiles));
    localStorage.setItem('dokan_demo_customer_phone',phone);
    localStorage.setItem('dokan_checkout_birth_demo_v1',birthdate);
    setAccount(profile);setError('');returnAfterLogin();
  };
  const updateBirth=(part:'day'|'month'|'year',raw:string)=>{
    const value=toEnglishDigits(raw).replace(/[^0-9]/g,'').slice(0,part==='year'?4:2);
    const next={...birth,[part]:value};setBirth(next);setError('');
    if(part==='year'&&value.length===4)finishSignup(next);
  };
  const goBack=()=>{
    setError('');
    if(step==='birthdate')setStep('name');
    else if(step==='name')setStep('code');
    else if(step==='code'){setCode('');setStep('phone')}
  };
  const returnAfterLogin=()=>{
    let target='/';
    try{target=sessionStorage.getItem('dokan_login_return_to')||'/';sessionStorage.removeItem('dokan_login_return_to')}catch{}
    if(!target.startsWith('/')||target.startsWith('//'))target='/';
    window.location.replace(target);
  };
  const logout=()=>{localStorage.removeItem('dokan_demo_customer_phone');localStorage.removeItem('dokan_checkout_birth_demo_v1');setAccount(null);setPhone('');setCode('');setName('');setBirth({day:'',month:'',year:''});setStep('phone')};

  return <main onClick={event=>{if((event.target as HTMLElement).closest('button,a,input,textarea,select,label,[role="button"]'))return;setShowcasePaused(value=>!value)}} className={'chsf-page chacc-page'+(theme==='dark'?' chacc-dark':'')+(showcasePaused?' chacc-paused':'')} dir="rtl">
    <section className="chacc-showcase" aria-label="محصولات فروشگاه‌ها" aria-hidden="true">
      {columns.map((items,column)=><div className={'chacc-column chacc-column-'+column} key={column}>
        <div className="chacc-track">{items.map(({image,size},index)=>
          <article className={"chacc-product chacc-product-size-"+size} key={image+'-'+index}>
            <img src={image} loading="lazy" decoding="async" alt="محصول منتخب" onError={event=>{event.currentTarget.onerror=null;event.currentTarget.src='https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&h=1600&q=85'}}/>
          </article>
        )}</div>
      </div>)}
    </section>

    <section className="chacc-auth-card" aria-label="حساب کاربری">
      <div className="chacc-form-top">
        <div className="chacc-appearance-actions">
          {step!=='phone'&&<button className="chacc-change-phone" type="button" aria-label="بازگشت به مرحله قبل" title="بازگشت به مرحله قبل" onClick={goBack}><ArrowRight size={18}/></button>}
          <button className="chacc-theme" type="button" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={()=>setTheme(value=>value==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
        </div>
        <a className="chacc-brand" href="/" aria-label="دکان، صفحه اصلی"><img src={theme==='dark'?'/account-night.svg':'/account-light.svg'} alt="دکان"/></a>
      </div>
      {!account&&<div className="chacc-login-copy"><h4 className="chacc-tagline" dir="ltr">One ecosystem to help your life grow.</h4></div>}
      {account?<StorefrontCustomerArea account={account} onAccountChange={next=>{const profiles=readProfiles();profiles[next.phone]=next;localStorage.setItem('dokan_demo_customer_profiles',JSON.stringify(profiles));setAccount(next)}} onLogout={logout} theme={theme} onToggleTheme={()=>setTheme(value=>value==='dark'?'light':'dark')}/>:<>


        {step==='phone'&&<form className="chacc-form" onSubmit={submitPhone}>
          <label htmlFor="chacc-phone">شماره تماس خود را برای دریافت کد ورود وارد نمایید.</label>
          <input className="chacc-phone-input" id="chacc-phone" type="tel" inputMode="numeric" autoComplete="tel" dir="ltr" value={phone} onChange={event=>{
            const clean=toEnglishDigits(event.target.value).replace(/[^0-9]/g,'').slice(0,11);
            setPhone(clean);
            if(clean.length===11&&clean.startsWith('09')){setCode('');setError('');setStep('code')}
            else if(clean.length===11){setError('شماره باید ۱۱ رقم باشد و با ۰۹ شروع شود.')}
            else setError('');
          }} maxLength={11}/>
          {error&&<p className="chacc-error chacc-phone-error" role="status">{error}</p>}
        </form>}

        {step==='code'&&<form className="chacc-form" onSubmit={event=>{event.preventDefault();if(code.length===4)verifyCode(code)}}>
          <label htmlFor="chacc-code">کد ارسال شده به شماره <b dir="ltr">{phone}</b></label>
          <input className="chacc-code-input" id="chacc-code" autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" value={code} onChange={event=>{const next=toEnglishDigits(event.target.value).replace(/[^0-9]/g,'').slice(0,4);setCode(next);setError('');if(next.length===4)verifyCode(next)}} maxLength={4}/>
        </form>}

        {step==='name'&&<form className="chacc-form" onSubmit={submitName}>
          <label htmlFor="chacc-name">نام و نام خانوادگی</label>
          <input className="chacc-name-input" id="chacc-name" type="text" autoComplete="name" autoFocus enterKeyHint="next" value={name} onChange={event=>setName(event.target.value)} maxLength={80}/>
          <small className="chacc-field-hint">برای ادامه، کلید «بعدی» صفحه‌کلید را بزنید.</small>
        </form>}
        {step==='birthdate'&&<form className="chacc-form chacc-birth-form" onSubmit={event=>{event.preventDefault();finishSignup(birth)}}>
          <label className="chacc-birth-title">تاریخ تولد شمسی</label>
          <div className="chacc-birth-fields">
            <label htmlFor="chacc-birth-day"><span>روز</span><input className="chacc-birth-input" id="chacc-birth-day" type="text" inputMode="numeric" autoFocus autoComplete="bday-day" aria-label="روز تولد" maxLength={2} enterKeyHint="next" value={birth.day} onChange={event=>updateBirth('day',event.target.value)}/></label>
            <label htmlFor="chacc-birth-month"><span>ماه</span><input className="chacc-birth-input" id="chacc-birth-month" type="text" inputMode="numeric" autoComplete="bday-month" aria-label="ماه تولد" maxLength={2} enterKeyHint="next" value={birth.month} onChange={event=>updateBirth('month',event.target.value)}/></label>
            <label htmlFor="chacc-birth-year"><span>سال</span><input className="chacc-birth-input" id="chacc-birth-year" type="text" inputMode="numeric" autoComplete="bday-year" aria-label="سال تولد شمسی" maxLength={4} enterKeyHint="done" value={birth.year} onChange={event=>updateBirth('year',event.target.value)}/></label>
          </div>
          {error&&<p className="chacc-error" role="alert">{error}</p>}
        </form>}

        {error&&step!=='phone'&&<p className="chacc-error" role="alert">{error}</p>}
      </>}
    </section>
  </main>;
}
