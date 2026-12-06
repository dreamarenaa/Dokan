import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowUpLeft,Heart,LogOut,MapPin,Package,Store,UserRound,X} from 'lucide-react';
import './customer-profile-menu.css';

type CustomerProfile={phone?:string;name?:string};
type CustomerPage='orders'|'addresses'|'favorites'|'profile';

const pages:{id:CustomerPage;label:string;Icon:typeof Package}[]=[
  {id:'orders',label:'سفارش‌ها',Icon:Package},
  {id:'addresses',label:'نشانی‌ها',Icon:MapPin},
  {id:'favorites',label:'علاقه‌مندی‌ها',Icon:Heart},
  {id:'profile',label:'اطلاعات حساب',Icon:UserRound},
];

export function openCustomerProfileMenu(){
  if(!localStorage.getItem('dokan_demo_customer_phone')){
    try{sessionStorage.setItem('dokan_login_return_to',location.pathname+location.search+location.hash||'/')}catch{}
    if(location.pathname!=='/my-account')location.assign('/my-account');
    return;
  }
  window.dispatchEvent(new Event('dokan:profile-menu-open'));
}

export function CustomerProfileMenuHost(){
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const show=()=>setOpen(true);
    window.addEventListener('dokan:profile-menu-open',show);
    return()=>window.removeEventListener('dokan:profile-menu-open',show);
  },[]);
  useEffect(()=>{
    if(!open)return;
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};
    window.addEventListener('keydown',closeOnEscape);
    return()=>{document.body.style.overflow=previous;window.removeEventListener('keydown',closeOnEscape)};
  },[open]);
  if(!open)return null;
  let profile:CustomerProfile={};
  try{
    const phone=localStorage.getItem('dokan_demo_customer_phone')||'';
    profile=JSON.parse(localStorage.getItem('dokan_demo_customer_profiles')||'{}')[phone]||{};
    profile.phone=phone;
  }catch{}
  const close=()=>setOpen(false);
  const logout=()=>{
    localStorage.removeItem('dokan_demo_customer_phone');
    localStorage.removeItem('dokan_checkout_birth_demo_v1');
    close();
    location.assign('/my-account');
  };
  return <div className="chpm-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
    <section className="chpm-panel" role="dialog" aria-modal="true" aria-labelledby="chpm-title" dir="rtl">
      <header className="chpm-header">
        <div className="chpm-avatar"><UserRound size={22}/></div>
        <div className="chpm-heading"><span>حساب کاربری دکان</span><h2 id="chpm-title">{profile.name||'کاربر جدید'}</h2><small dir="ltr">{profile.phone||''}</small></div>
        <button className="chpm-close" type="button" onClick={close} aria-label="بستن منوی پروفایل"><X size={19}/></button>
      </header>
      <a className="chpm-overview" href="/my-account"><span><UserRound size={17}/></span><b>نمای کلی حساب</b><ArrowLeft size={16}/></a>
      <nav className="chpm-grid" aria-label="صفحه‌های حساب کاربری">
        {pages.map(({id,label,Icon})=><a href={'/my-account?view='+id} key={id} className="chpm-link">
          <span className="chpm-link-icon"><Icon size={20} strokeWidth={1.8}/></span><b>{label}</b><ArrowLeft className="chpm-link-arrow" size={15}/>
        </a>)}
      </nav>
      <a className="chpm-store" href="/seller"><span><Store size={19}/></span><div><b>ساخت فروشگاه</b><small>ورود به پنل فروشگاه‌ها</small></div><ArrowUpLeft size={17}/></a>
      <button className="chpm-logout" type="button" onClick={logout}><LogOut size={17}/> خروج از حساب</button>
    </section>
  </div>;
}

export default CustomerProfileMenuHost;
