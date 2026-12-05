import {useEffect,useMemo,useState,type FormEvent} from 'react';
import {ArrowLeft,Check,LockKeyhole,Moon,Phone,ShieldCheck,Sun,UserRound} from 'lucide-react';
import './storefront-account.css';

type CatalogProduct={
  id:number;
  public_id:string;
  name:string;
  image_count?:number;
  sale_price?:number;
  min_sale_price?:number;
  max_sale_price?:number;
};
type Account={phone:string;name:string};

const toEnglishDigits=(value:string)=>value.replace(/[۰-۹٠-٩]/g,char=>{
  const persian='۰۱۲۳۴۵۶۷۸۹',arabic='٠١٢٣٤٥٦٧٨٩';
  const p=persian.indexOf(char);
  return String(p>=0?p:arabic.indexOf(char));
});
const readProfiles=():Record<string,Account>=>{
  try{return JSON.parse(localStorage.getItem('dokan_demo_customer_profiles')||'{}')}catch{return {}}
};
const toman=(value:number)=>Number(value||0).toLocaleString('fa-IR')+' تومان';

export default function StorefrontAccount(){
  const [theme,setTheme]=useState<'light'|'dark'>(()=>localStorage.getItem('sc_theme')==='dark'?'dark':'light');
  const [products,setProducts]=useState<CatalogProduct[]>([]);
  const [step,setStep]=useState<'phone'|'code'|'name'>('phone');
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [name,setName]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [account,setAccount]=useState<Account|null>(()=>{const active=localStorage.getItem('dokan_demo_customer_phone');return active?readProfiles()[active]||null:null});

  useEffect(()=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('sc_theme',theme);
    localStorage.setItem('chsf-theme',theme);
    window.dispatchEvent(new CustomEvent('dokan-theme-change',{detail:theme}));
  },[theme]);

  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/storefront/catalog',{signal:controller.signal})
      .then(async response=>{if(!response.ok)throw new Error('');const body=await response.json();setProducts(Array.isArray(body.products)?body.products:[])})
      .catch(()=>{})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return()=>controller.abort();
  },[]);

  const columns=useMemo(()=>[0,1,2].map(column=>{
    const images=products.filter(product=>Number(product.image_count)>0);
    const pool=images.length?images:products;
    const items=pool.filter((_,index)=>index%3===column);
    const selected=items.length?items:pool.slice(column,column+1);
    if(!selected.length)return [];
    let repetitions=Math.max(4,Math.ceil(8/selected.length));
    while((selected.length*repetitions)%4!==0)repetitions++;
    const base=Array.from({length:repetitions},()=>selected).flat();
    return [...base,...base].map((product,index)=>({product,size:index%4}));
  }),[products]);

  const submitPhone=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const clean=toEnglishDigits(phone).replace(/[^0-9+]/g,'');
    const numeric=clean.replace(/[^0-9]/g,'');
    if(numeric.length<5||numeric.length>15){setError('شماره تلفن را بررسی کن و دوباره واردش کن.');return}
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

  return <main className={'chsf-page chacc-page'+(theme==='dark'?' chacc-dark':'')} dir="rtl">
    <header className="chacc-header">
      <a className="chacc-home" href="/" aria-label="صفحه اصلی"><ArrowLeft size={18}/><span>صفحه اصلی</span></a>
      <a className="chacc-brand" href="/" aria-label="دکان، صفحه اصلی"><img src={theme==='dark'?'/night.svg':'/light.svg'} alt="دکان"/></a>
      <button className="chacc-theme" type="button" aria-label={theme==='dark'?'حالت روشن':'حالت تاریک'} onClick={()=>setTheme(value=>value==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
    </header>

    <section className="chacc-showcase" aria-label="محصولات فروشگاه‌ها" aria-hidden="true">
      {columns.map((items,column)=><div className={'chacc-column chacc-column-'+column} key={column}>
        <div className="chacc-track">{items.map(({product,size},index)=>{
          const low=Number(product.min_sale_price??product.sale_price??0);
          const high=Number(product.max_sale_price??product.sale_price??low);
          return <article className={"chacc-product chacc-product-size-"+size} key={String(product.id)+'-'+index}>
            {Number(product.image_count)>0?<img src={'/api/public/products/'+product.id+'/image'} loading="lazy" decoding="async" alt=""/>:<div className="chacc-product-empty"><ShieldCheck size={23}/></div>}
            <div className="chacc-product-info"><span>{product.name}</span><b>{low===high?toman(low):'از '+toman(low)}</b></div>
          </article>;
        })}</div>
      </div>)}
      {!products.length&&!loading&&<div className="chacc-showcase-empty">از ویترین دکان انتخاب کن</div>}
    </section>

    <section className="chacc-auth-card" aria-labelledby="chacc-title">
      {account?<div className="chacc-profile-state">
        <div className="chacc-avatar"><UserRound size={25}/></div>
        <span className="chacc-eyebrow">حساب دکان</span>
        <h1 id="chacc-title">سلام {account.name}</h1>
        <p className="chacc-phone-line" dir="ltr">{account.phone}</p>
        <div className="chacc-demo-note"><ShieldCheck size={16}/> ورود آزمایشی روی همین دستگاه ذخیره شده است.</div>
        <button className="chacc-secondary" type="button" onClick={logout}>خروج از حساب</button>
      </div>:<>
        <div className="chacc-card-heading">
          <span className="chacc-eyebrow">خرید از فروشگاه‌های دکان</span>
          <h1 id="chacc-title">ورود یا ثبت‌نام</h1>
          <p>با شماره تلفنت وارد شو و خریدت را ادامه بده.</p>
        </div>

        <div className="chacc-code-hint">
          <span><LockKeyhole size={15}/> کد ورود آزمایشی</span>
          <b dir="ltr">۱۲۳۴</b>
        </div>

        {step==='phone'&&<form className="chacc-form" onSubmit={submitPhone}>
          <label htmlFor="chacc-phone">شماره تلفن</label>
          <div className="chacc-input-wrap"><Phone size={17}/><input id="chacc-phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="09xxxxxxxxx" value={phone} onChange={event=>setPhone(event.target.value)} maxLength={18}/></div>
          <button className="chacc-primary" type="submit">دریافت کد ورود <ArrowLeft size={17}/></button>
        </form>}

        {step==='code'&&<form className="chacc-form" onSubmit={submitCode}>
          <label htmlFor="chacc-code">کد ارسال‌شده برای <b dir="ltr">{phone}</b></label>
          <input className="chacc-code-input" id="chacc-code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="----" value={code} onChange={event=>setCode(toEnglishDigits(event.target.value).replace(/[^0-9]/g,'').slice(0,4))} maxLength={4}/>
          <button className="chacc-primary" type="submit">تأیید کد و ادامه <Check size={17}/></button>
          <button className="chacc-back" type="button" onClick={()=>{setStep('phone');setError('')}}>ویرایش شماره</button>
        </form>}

        {step==='name'&&<form className="chacc-form" onSubmit={submitName}>
          <label htmlFor="chacc-name">اسمت را وارد کن</label>
          <input className="chacc-name-input" id="chacc-name" type="text" autoComplete="name" placeholder="نام و نام خانوادگی" value={name} onChange={event=>setName(event.target.value)} maxLength={80}/>
          <button className="chacc-primary" type="submit">ساخت حساب <Check size={17}/></button>
          <button className="chacc-back" type="button" onClick={()=>{setStep('code');setError('')}}>بازگشت به تأیید شماره</button>
        </form>}

        {error&&<p className="chacc-error" role="alert">{error}</p>}
        <p className="chacc-terms">با ادامه، شرایط استفاده از دکان را می‌پذیری.</p>
      </>}
    </section>
  </main>;
}
