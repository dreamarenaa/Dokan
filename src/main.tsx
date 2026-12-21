import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {useEffect,useRef,useState} from 'react';
import DokanLoader from './DokanLoader';
import App from './App.tsx';
import {isSellerHost,isDemoPath,isOldSellerPath} from './seller/seller-routing';
import './index.css';
import './site-typography.css';
import './dokan-loader.css';
import './storefront/dokan-final.css';
import './seller/seller-final.css';
import {customerRequest,customerSignedIn,clearCustomerSession,CustomerApiError,type CustomerAccount} from './storefront/customer-session';

type State = {error: Error | null};
const copyErrorReport=async(report:string)=>{try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(report);return;}const input=document.createElement('textarea');input.value=report;input.style.position='fixed';input.style.top='0';input.style.opacity='0';document.body.appendChild(input);input.focus();input.select();const copied=document.execCommand('copy');input.remove();if(copied)return;throw new Error('copy failed')}catch{window.prompt('گزارش خطا را انتخاب و کپی کنید:',report)}};
class AppErrorBoundary extends React.Component<React.PropsWithChildren,State> {
  state:State={error:null};
  static getDerivedStateFromError(error:Error):State {return {error};}
  componentDidCatch(error:Error, info:React.ErrorInfo) {
    console.error('[Dokan] React rendering failed',error,info.componentStack);
    window.dispatchEvent(new CustomEvent('dokan:runtime-error',{detail:{message:String(error),stack:error.stack,componentStack:info.componentStack}}));
  }
  render(){if(!this.state.error)return this.props.children;
    const report=`React render error: ${this.state.error.message}\n${this.state.error.stack||''}\nURL: ${location.href}\nUA: ${navigator.userAgent}`;
    return <div dir="rtl" style={{minHeight:'100dvh',background:'#101914',color:'#f6faf7',padding:'36px 18px',fontFamily:'system-ui',lineHeight:1.9}}><div style={{maxWidth:680,margin:'auto'}}><h2>دکان با خطای اجرا روبه‌رو شد</h2><p>اطلاعات شما حذف نشده است. گزارش زیر را کپی کنید و برای پشتیبانی بفرستید.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',direction:'ltr',textAlign:'left',background:'#203029',padding:16,borderRadius:12,fontSize:12}}>{report}</pre><button style={{padding:'10px 16px',margin:5,borderRadius:8}} onClick={()=>void copyErrorReport(report)}>کپی گزارش</button><button style={{padding:'10px 16px',margin:5,borderRadius:8}} onClick={()=>location.reload()}>بارگذاری دوباره</button></div></div>;
  }
}
// Keep sessions, referrals and carts saved before the Dokan rename.
function migrateBrowserStorage() {
  try {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) {
        const newKey = key.replace(/^(?:chooneh|bazzar)_/, 'dokan_');
        if (newKey === key) continue;
        const value = storage.getItem(key);
        if (value !== null && storage.getItem(newKey) === null) {
          storage.setItem(newKey, value);
        }
        storage.removeItem(key);
      }
    }
  } catch {
    // The storefront can still render when browser storage is unavailable.
  }
}
migrateBrowserStorage();
// Authenticated customer requests only; do not attach customer tokens to other origins or seller APIs.
const originalFetch=window.fetch.bind(window);
window.fetch=(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith('/api/storefront/')||url.pathname.startsWith('/api/storefront/account'))return originalFetch(input,init);
  const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));
  const token=localStorage.getItem('dokan_customer_token');
  if(token)headers.set('Authorization','Bearer '+token);
  return originalFetch(input,{...init,headers}).then(response=>{
    if(response.status===401&&!location.pathname.startsWith('/account')&&!isSellerHost()&&!isDemoPath()){
      clearCustomerSession();sessionStorage.setItem('dokan_login_return_to',location.pathname+location.search+location.hash);location.replace('/account');
    }
    return response;
  });
};
const ownLoginPage=()=>(/^\/(?:store|s)\/dokan\/?$/.test(location.pathname)&&new URLSearchParams(location.search).get('demo')==='1')||isSellerHost()||isDemoPath()||isOldSellerPath()||/^\/(?:account|my-account|admin|affiliate)(?:\/|$)/.test(location.pathname);
function CustomerGate({children}:React.PropsWithChildren){
  const [ready,setReady]=useState(ownLoginPage);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(ownLoginPage())return;
    const controller=new AbortController();
    const redirect=()=>{sessionStorage.setItem('dokan_login_return_to',location.pathname+location.search+location.hash);location.replace('/account')};
    const check=()=>{
      if(!customerSignedIn()){redirect();return;}
      customerRequest<CustomerAccount>('',{signal:controller.signal}).then(profile=>{
        if(controller.signal.aborted)return;
        if(!profile.birthdate){redirect();return;}setReady(true);setFailed(false);
      }).catch(error=>{
        if(controller.signal.aborted)return;
        if(error instanceof CustomerApiError&&error.status===401){clearCustomerSession();redirect();}
        else setFailed(true);
      });
    };
    check();
    const restore=(event:PageTransitionEvent)=>{if(event.persisted){setReady(false);check();}};
    window.addEventListener('pageshow',restore);
    return()=>{controller.abort();window.removeEventListener('pageshow',restore)};
  },[]);
  if(failed)return <main dir="rtl" style={{padding:24,textAlign:'center'}}><p>ارتباط با حساب برقرار نشد.</p><button onClick={()=>location.reload()}>تلاش دوباره</button></main>;
  return ready?<>{children}</>:<DokanLoader/>;
}


const profileLoaderOwnsPage=()=>['/account','/profile'].includes(window.location.pathname);

function PageLoaderRoot({children}:React.PropsWithChildren){
  const [visible,setVisible]=useState(()=>!profileLoaderOwnsPage());
  const timer=useRef<number|null>(null);
  useEffect(()=>{
    const show=()=>{if(timer.current!==null)window.clearTimeout(timer.current);if(profileLoaderOwnsPage()){setVisible(false);return}setVisible(true);timer.current=window.setTimeout(()=>setVisible(false),2340)};
    const originalPush=window.history.pushState;
    const originalReplace=window.history.replaceState;
    window.history.pushState=((...args:any[])=>{const result=originalPush.apply(window.history,args);show();return result}) as History['pushState'];
    window.history.replaceState=((...args:any[])=>{const result=originalReplace.apply(window.history,args);show();return result}) as History['replaceState'];
    window.addEventListener('dokan:page-loading',show);
    window.addEventListener('popstate',show);
    window.addEventListener('hashchange',show);
    if(!profileLoaderOwnsPage())timer.current=window.setTimeout(()=>setVisible(false),2340);
    return()=>{
      if(timer.current!==null)window.clearTimeout(timer.current);
      window.history.pushState=originalPush;
      window.history.replaceState=originalReplace;
      window.removeEventListener('dokan:page-loading',show);
      window.removeEventListener('popstate',show);
      window.removeEventListener('hashchange',show);
    };
  },[]);
  return <>{children}{visible&&<DokanLoader label="در حال بارگذاری صفحه"/>}</>;
}

if(!document.documentElement.classList.contains('dokan-desktop-viewport'))createRoot(document.getElementById('root')!).render(<StrictMode><AppErrorBoundary><CustomerGate><PageLoaderRoot><App/></PageLoaderRoot></CustomerGate></AppErrorBoundary></StrictMode>);
