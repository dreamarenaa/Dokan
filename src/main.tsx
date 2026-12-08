import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {useEffect,useRef,useState} from 'react';
import DokanLoader from './DokanLoader';
import App from './App.tsx';
import './index.css';
import './site-typography.css';
import './dokan-loader.css';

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

const profileLoaderOwnsPage=()=>['/account','/profile'].includes(window.location.pathname);

function PageLoaderRoot({children}:React.PropsWithChildren){
  const [visible,setVisible]=useState(()=>!profileLoaderOwnsPage());
  const timer=useRef<number|null>(null);
  useEffect(()=>{
    const show=()=>{if(timer.current!==null)window.clearTimeout(timer.current);if(profileLoaderOwnsPage()){setVisible(false);return}setVisible(true);timer.current=window.setTimeout(()=>setVisible(false),2000)};
    const originalPush=window.history.pushState;
    const originalReplace=window.history.replaceState;
    window.history.pushState=((...args:any[])=>{const result=originalPush.apply(window.history,args);show();return result}) as History['pushState'];
    window.history.replaceState=((...args:any[])=>{const result=originalReplace.apply(window.history,args);show();return result}) as History['replaceState'];
    window.addEventListener('dokan:page-loading',show);
    window.addEventListener('popstate',show);
    window.addEventListener('hashchange',show);
    if(!profileLoaderOwnsPage())timer.current=window.setTimeout(()=>setVisible(false),2000);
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

if(!document.documentElement.classList.contains('dokan-desktop-viewport'))createRoot(document.getElementById('root')!).render(<StrictMode><AppErrorBoundary><PageLoaderRoot><App/></PageLoaderRoot></AppErrorBoundary></StrictMode>);
