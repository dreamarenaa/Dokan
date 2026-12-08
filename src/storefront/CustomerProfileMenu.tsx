import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowUpLeft,Heart,LogOut,MapPin,Package,Store,UserRound,X} from 'lucide-react';
import {clearCustomerSession, CustomerApiError, customerRequest, customerSignedIn, logoutCustomer, type CustomerAccount} from './customer-session';
import './customer-profile-menu.css';

type CustomerPage='orders'|'addresses'|'favorites'|'profile';

const pages:{id:CustomerPage;label:string;Icon:typeof Package}[]=[
  {id:'orders',label:'سفارش‌ها',Icon:Package},
  {id:'addresses',label:'نشانی‌ها',Icon:MapPin},
  {id:'favorites',label:'علاقه‌مندی‌ها',Icon:Heart},
  {id:'profile',label:'اطلاعات حساب',Icon:UserRound},
];

export function openCustomerProfileMenu(){
  if(!customerSignedIn()){
    try{sessionStorage.setItem('dokan_login_return_to',location.pathname+location.search+location.hash||'/')}catch{}
    if(location.pathname!=='/account')location.assign('/account');
    return;
  }
  window.dispatchEvent(new Event('dokan:profile-menu-open'));
}

export function CustomerProfileMenuHost(){
  const [open,setOpen]=useState(false);
  const [profile,setProfile]=useState<CustomerAccount|null>(null);
  const [error,setError]=useState('');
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
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    setError('');
    customerRequest<CustomerAccount>('',{signal:controller.signal}).then(setProfile).catch(reason=>{
      if(controller.signal.aborted)return;
      if(reason instanceof CustomerApiError && reason.status===401){clearCustomerSession();location.assign('/account');return}
      setError(reason.message);
    });
    return()=>controller.abort();
  },[open]);
  if(!open)return null;
  const close=()=>setOpen(false);
  const logout=async ()=>{
    try {await logoutCustomer();close();location.assign('/account')}
    catch(reason){setError(reason.message)}
  };
  return <div className="chpm-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)close()}}>
    <section className="chpm-panel" role="dialog" aria-modal="true" aria-labelledby="chpm-title" dir="rtl">
      <header className="chpm-header">
        <div className="chpm-avatar"><UserRound size={22}/></div>
        <div className="chpm-heading"><span>حساب کاربری دکان</span><h2 id="chpm-title">{profile?.name||'کاربر جدید'}</h2><small dir="ltr">{profile?.phone||''}</small></div>
        <button className="chpm-close" type="button" onClick={close} aria-label="بستن منوی پروفایل"><X size={19}/></button>
      </header>
      <a className="chpm-overview" href="/account"><span><UserRound size={17}/></span><b>نمای کلی حساب</b><ArrowLeft size={16}/></a>
      {error&&<p role="alert">{error}</p>}
      <nav className="chpm-grid" aria-label="صفحه‌های حساب کاربری">
        {pages.map(({id,label,Icon})=><a href={'/account?view='+id} key={id} className="chpm-link">
          <span className="chpm-link-icon"><Icon size={20} strokeWidth={1.8}/></span><b>{label}</b><ArrowLeft className="chpm-link-arrow" size={15}/>
        </a>)}
      </nav>
      <a className="chpm-store" href="https://store.dokan.one"><span><Store size={19}/></span><div><b>ساخت فروشگاه</b><small>ورود به پنل فروشگاه‌ها</small></div><ArrowUpLeft size={17}/></a>
      <button className="chpm-logout" type="button" onClick={logout}><LogOut size={17}/> خروج از حساب</button>
    </section>
  </div>;
}

export default CustomerProfileMenuHost;
