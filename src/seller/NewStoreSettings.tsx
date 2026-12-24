import {useState} from 'react';
import {Store} from 'lucide-react';
import './seller-setup.css';

type Props = {api:(path:string,opts?:RequestInit)=>Promise<any>; reload:()=>Promise<void>;linkOnly?:boolean};
export default function NewStoreSettings({api,reload,linkOnly=false}:Props){
  const [name,setName]=useState('');
  const [slug,setSlug]=useState('');
  const [description,setDescription]=useState('');
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const submit=async(mode:'create'|'link')=>{
    if(busy)return;
    setBusy(true);setError('');
    try{
      if(mode==='create'){
        await api('/store/create',{method:'POST',body:JSON.stringify({name,slug,description,
          promoCode:sessionStorage.getItem('dokan_promo')||'',referrerStoreId:Number(sessionStorage.getItem('dokan_ref')||0)})});
        sessionStorage.removeItem('dokan_promo');sessionStorage.removeItem('dokan_ref');
      }else{
        // Verify the old credentials using the existing seller login.
        const {token}=await api('/auth/login',{method:'POST',body:JSON.stringify({username,password})});
        await api('/store/link',{method:'POST',body:JSON.stringify({sellerToken:token})});
        setPassword('');
      }
      await reload();
    }catch(e:any){setError(e.message||'عملیات انجام نشد. دوباره تلاش کنید.')}
    finally{setBusy(false)}
  };
  return <section className="pageSection storeSettingsPage" dir="rtl">
    {!linkOnly&&<article className="storeProfileCard">
      <div className="storeSectionTitle"><Store size={18}/><div><b>فروشگاه</b></div></div>
      
      <form className="sellerCreateForm" onSubmit={e=>{e.preventDefault();void submit('create')}}>
        <label>نام فروشگاه<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>آدرس فروشگاه<input dir="ltr" required minLength={3} maxLength={64} pattern="[a-z0-9_-]+" value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,''))}/></label>
        <small dir="ltr" className="muted">dokan.one/store/{slug||'your-store'}</small>
        <label>درباره فروشگاه <small>اختیاری</small><textarea maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
        <button type="submit" className="primary" disabled={busy||name.trim().length<2||slug.length<3}>{busy?'در حال انجام…':'ساخت فروشگاه'}</button>
      </form>
    </article>}
    {error&&<button type="button" className="alert sellerToast" onClick={()=>setError('')} role="status">{error}</button>}
    <details className="storeProfileCard sellerLinkPrevious">
      <summary>فروشگاه قبلی دارم</summary>
      <form className="sellerCreateForm" onSubmit={e=>{e.preventDefault();void submit('link')}}>
        <p className="muted">برای اتصال امن فروشگاه قبلی به شماره تأییدشده، فقط یک بار نام کاربری و رمز عبور فروشنده را وارد کنید.</p>
        <label>نام کاربری<input dir="ltr" autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label>
        <label>رمز عبور<input dir="ltr" autoComplete="current-password" type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button className="primary" disabled={busy||!username.trim()||!password}>اتصال فروشگاه قبلی</button>
      </form>
    </details>
  </section>;
}
