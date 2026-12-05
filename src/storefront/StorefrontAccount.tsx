import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {Check,Moon,ShieldCheck,Sun,UserRound} from 'lucide-react';
import './storefront-account.css';

type Account={phone:string;name:string};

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
  const [step,setStep]=useState<'phone'|'code'|'name'>('phone');
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [name,setName]=useState('');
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
  const submitCode=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(toEnglishDigits(code).trim()!=='1234'){setError('کد ورود آزمایشی ۱۲۳۴ است.');return}
    const profiles=readProfiles();
    const existing=profiles[phone];
    if(existing){localStorage.setItem('dokan_demo_customer_phone',phone);setAccount(existing);setError('');return}
    setError('');setStep('name');
  };
  const submitName=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const clean=name.trim();
    if(clean.length<2){setError('نامت را وارد کن تا ثبت‌نام کامل شود.');return}
    const profile={phone,name:clean};
    const profiles=readProfiles();
    profiles[phone]=profile;
    localStorage.setItem('dokan_demo_customer_profiles',JSON.stringify(profiles));
    localStorage.setItem('dokan_demo_customer_phone',phone);
    setAccount(profile);setError('');
  };
  const logout=()=>{localStorage.removeItem('dokan_demo_customer_phone');setAccount(null);setPhone('');setCode('');setName('');setStep('phone')};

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
        <button className="chacc-theme" type="button" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={()=>setTheme(value=>value==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
        <div className="chacc-brand-stack">
          <a className="chacc-brand" href="/" aria-label="دکان، صفحه اصلی"><img src={theme==='dark'?'/account-night.svg':'/account-light.svg'} alt="دکان"/></a>
          {!account&&<h4 className="chacc-tagline" dir="ltr">One ecosystem to help your life grow.</h4>}
        </div>
      </div>
      {account?<div className="chacc-profile-state">
        <div className="chacc-avatar"><UserRound size={25}/></div>
        <span className="chacc-eyebrow">حساب دکان</span>
        <h1 id="chacc-title">سلام {account.name}</h1>
        <p className="chacc-phone-line" dir="ltr">{account.phone}</p>
        <div className="chacc-demo-note"><ShieldCheck size={16}/> ورود آزمایشی روی همین دستگاه ذخیره شده است.</div>
        <button className="chacc-secondary" type="button" onClick={logout}>خروج از حساب</button>
      </div>:<>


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

        {step==='code'&&<form className="chacc-form" onSubmit={submitCode}>
          <label htmlFor="chacc-code">کد ارسال‌شده برای <b dir="ltr">{phone}</b></label>
          <input className="chacc-code-input" id="chacc-code" autoFocus type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="----" value={code} onChange={event=>setCode(toEnglishDigits(event.target.value).replace(/[^0-9]/g,'').slice(0,4))} maxLength={4}/>
          <button className="chacc-primary" type="submit">تأیید کد و ادامه <Check size={17}/></button>
          <button className="chacc-back" type="button" onClick={()=>{setStep('phone');setError('')}}>ویرایش شماره</button>
        </form>}

        {step==='name'&&<form className="chacc-form" onSubmit={submitName}>
          <label htmlFor="chacc-name">اسمت را وارد کن</label>
          <input className="chacc-name-input" id="chacc-name" type="text" autoComplete="name" placeholder="نام و نام خانوادگی" value={name} onChange={event=>setName(event.target.value)} maxLength={80}/>
          <button className="chacc-primary" type="submit">ساخت حساب <Check size={17}/></button>
          <button className="chacc-back" type="button" onClick={()=>{setStep('code');setError('')}}>بازگشت به تأیید شماره</button>
        </form>}

        {error&&step!=='phone'&&<p className="chacc-error" role="alert">{error}</p>}
      </>}
    </section>
  </main>;
}
