import {useEffect,useState} from 'react';
import {ChevronDown,ChevronUp,X,Trash2,Plus,Minus,ShoppingBag,Package,SlidersHorizontal} from 'lucide-react';
import './storefront-cart.css';
import ShopHeader from './ShopHeader';
import StoreNameBadge from './StoreNameBadge';
export type CartLine={id:string;name:string;price:number;quantity:number;variants?:string[];image?:string;stock?:number;publicId?:string;variantId?:number};
export type CartGroup={id:string;name:string;rating?:number;logo?:string;slug?:string;items:CartLine[]};
const TomanIcon=()=> <svg className="cart-toman-icon" viewBox="0 0 67.66 125.53" width="10" height="19" fill="currentColor" aria-hidden="true">
 <rect x="28.83" y="86.99" width="9.66" height="9.67"/>
 <path d="M67.49,86.99v28.87c0,2.67-1.08,5.09-2.83,6.84s-4.17,2.83-6.84,2.83H9.84c-5.34,0-9.67-4.33-9.67-9.67v-28.87c2.67,0,5.09,1.08,6.84,2.83s2.83,4.17,2.83,6.84v19.2h47.98v-19.2c0-2.67,1.08-5.09,2.83-6.84s4.17-2.83,6.84-2.83Z"/>
 <path d="M64.66,55.99c-1.75-1.75-4.17-2.83-6.84-2.83h-19.33v19.33H9.67v-29c0-2.67-1.08-5.08-2.83-6.83s-4.17-2.83-6.84-2.83v48.33h67.49v-19.33c0-2.67-1.08-5.09-2.83-6.84ZM48.16,72.49v-9.66h9.66v9.66h-9.66Z"/>
 <path d="M67.49,9.67h-19.33V0h9.66c2.67,0,5.09,1.08,6.84,2.83s2.83,4.17,2.83,6.84Z"/>
 <path d="M29,19.33V0H9.67c-2.67,0-5.09,1.08-6.84,2.83S0,6.99,0,9.66v19.34h19.33v9.66c0,5.34,4.33,9.67,9.67,9.67v-19.33h29c2.67,0,5.08-1.08,6.83-2.83s2.83-4.17 2.83-6.84H29ZM19.33,19.33h-9.66v-9.66h9.66v9.66Z"/>
</svg>;
const formatDigits=(value:string)=>value.replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632));
export default function StorefrontCart({initialGroups=[],onCheckout,onClose,onChange,onProduct,onStore,darkMode}:{initialGroups?:CartGroup[];onCheckout?:(group:CartGroup)=>void;onClose?:()=>void;onChange?:(groups:CartGroup[])=>void;onProduct?:(line:CartLine,group:CartGroup)=>void;onStore?:(group:CartGroup)=>void;darkMode?:boolean}){
 const [groups,setGroups]=useState(initialGroups);
 const [collapsed,setCollapsed]=useState<string[]>([]);
 const [dark,setDark]=useState(darkMode??(localStorage.getItem('sc_theme')==='dark'));
 useEffect(()=>{if(darkMode!==undefined)setDark(darkMode)},[darkMode]);
 useEffect(()=>{const sync=()=>setDark(document.documentElement.dataset.theme==='dark'||localStorage.getItem('sc_theme')==='dark');window.addEventListener('storage',sync);window.addEventListener('dokan-theme-change',sync);return()=>{window.removeEventListener('storage',sync);window.removeEventListener('dokan-theme-change',sync)}},[]);
 useEffect(()=>{onChange?.(groups)},[groups]);
 const [detail,setDetail]=useState<string|null>(null);
 const [quantityDrafts,setQuantityDrafts]=useState<Record<string,string>>({});
 const toggleGroup=(id:string)=>setCollapsed(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
 const change=(gid:string,id:string,quantity:number)=>setGroups(gs=>gs.map(g=>g.id!==gid?g:{...g,items:g.items.map(p=>p.id!==id?p:{...p,quantity:Math.max(1,Math.min(p.stock??9999,quantity))})}));
 const remove=(gid:string,id:string)=>setGroups(gs=>gs.map(g=>g.id!==gid?g:{...g,items:g.items.filter(p=>p.id!==id)}).filter(g=>g.items.length));
 const money=(n:number)=>n.toLocaleString('fa-IR');
 const commitQuantity=(key:string,gid:string,id:string,current:number,stock?:number)=>{const parsed=Number(quantityDrafts[key]??'');if(Number.isFinite(parsed)&&parsed>0)change(gid,id,Math.min(stock??9999,Math.floor(parsed)));setQuantityDrafts(v=>{const next={...v};delete next[key];return next})};
 return <div className={'dokan-cart chsf-page '+(dark?'cart-dark':'')} dir="rtl">
  <ShopHeader theme={dark?'dark':'light'} action="close" profileAsHome onAction={onClose||(()=>window.history.back())} onToggleTheme={()=>{const next=!dark;setDark(next);localStorage.setItem('sc_theme',next?'dark':'light');document.documentElement.dataset.theme=next?'dark':'light';window.dispatchEvent(new Event('dokan-theme-change'))}}/>
  {!groups.length&&<div className="cart-empty"><ShoppingBag size={38}/><p>سبد خرید شما خالی است.</p></div>}
  {groups.map(g=>{const folded=collapsed.includes(g.id);const total=g.items.reduce((n,p)=>n+p.price*p.quantity,0);return <section className={'cart-store '+(folded?'cart-store-folded':'')} key={g.id}>
   <div className="cart-store-head" onClick={()=>toggleGroup(g.id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleGroup(g.id)}}}><div className="cart-store-identity"><div className="cart-store-badge-wrap" onClick={e=>e.stopPropagation()}><StoreNameBadge name={g.name} href={g.slug?`/store/${encodeURIComponent(g.slug)}`:undefined} className="cart-store-shared-badge" onClick={onStore?()=>onStore(g):undefined} /></div></div><div className="cart-store-actions"><button className="cart-store-trash" aria-label={`حذف محصولات فروشگاه ${g.name}`} onClick={e=>{e.stopPropagation();setGroups(gs=>gs.filter(x=>x.id!==g.id));setDetail(null)}}><Trash2 size={16}/></button><button className="cart-round cart-toggle" onClick={e=>{e.stopPropagation();toggleGroup(g.id)}} aria-label={folded?'باز کردن':'بستن'} aria-expanded={!folded}>{folded?<ChevronDown/>:<ChevronUp/>}</button></div></div>
   {!folded&&<><div className="cart-lines">{g.items.map(p=>{const key=`${g.id}:${p.id}`;const opened=detail===key;return <article className={'cart-line '+(opened?'cart-line-open':'')} key={p.id}>
    <div className="cart-product-row" role="button" tabIndex={0} aria-expanded={opened} aria-label={`نمایش جزئیات ${p.name}`} onClick={()=>setDetail(v=>v===key?null:key)} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setDetail(v=>v===key?null:key)}}}>
      <span className="cart-product-info"><span className="cart-thumb">{p.image?<img src={p.image} alt=""/>:<Package size={16}/>}</span><span className="cart-product-text">{onProduct?<button type="button" className="cart-product-name-link" title={p.name} onClick={e=>{e.stopPropagation();onProduct(p,g)}}><span>{p.name}</span></button>:<strong title={p.name}>{p.name}</strong>}</span></span>
      <span className="cart-price-and-toggle"><span className="cart-line-price"><strong>{money(p.price*p.quantity)} <TomanIcon/></strong></span><span className="cart-item-toggle" aria-hidden="true">{opened?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</span></span>
    </div>
    {opened&&<div className="cart-detail-popover"><div className="cart-detail-inline"><div className="cart-detail-controls"><div className="cart-qty"><button aria-label="افزایش تعداد" disabled={p.stock!==undefined&&p.quantity>=p.stock} onClick={()=>change(g.id,p.id,p.quantity+1)}><Plus size={16}/></button><input aria-label={`تعداد ${p.name}`} type="text" inputMode="numeric" pattern="[0-9۰-۹٠-٩]*" value={quantityDrafts[key]??p.quantity.toLocaleString('fa-IR')} onClick={e=>e.stopPropagation()} onChange={e=>setQuantityDrafts(v=>({...v,[key]:formatDigits(e.target.value).replace(/[^0-9]/g,'')}))} onBlur={()=>commitQuantity(key,g.id,p.id,p.quantity,p.stock)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commitQuantity(key,g.id,p.id,p.quantity,p.stock);e.currentTarget.blur()}if(e.key==='Escape'){setQuantityDrafts(v=>{const next={...v};delete next[key];return next});e.currentTarget.blur()}}}/><button aria-label="کاهش تعداد" disabled={p.quantity<=1} onClick={()=>change(g.id,p.id,p.quantity-1)}><Minus size={16}/></button></div><button className="cart-detail-delete" aria-label="حذف محصول" title="حذف محصول" onClick={()=>{remove(g.id,p.id);setDetail(null)}}><Trash2 size={16}/></button></div>{Boolean(p.variants?.filter(Boolean).length)&&<span className="cart-variant-pill" title={p.variants!.join(' • ')}><SlidersHorizontal className="cart-variant-icon" size={14} aria-hidden="true"/><span className="cart-variant-label">{p.variants!.join(' • ')}</span></span>}</div></div>}
   </article>})}</div><footer className="cart-store-foot"><div className="cart-total-row"><span>مبلغ سبد خرید</span><strong>{money(total)} <TomanIcon/></strong></div><button className="cart-checkout-button" onClick={()=>onCheckout?.(g)}>پرداخت و ثبت سفارش</button></footer></>}
  </section>})}
 </div>;
}
