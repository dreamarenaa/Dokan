import {useEffect,useMemo,useState} from 'react';
import {ChevronDown,ChevronUp,X,Trash2,Plus,Minus,ShoppingBag,Package,ArrowUpRight,SlidersHorizontal} from 'lucide-react';
import './storefront-cart.css';
import ShopHeader from './ShopHeader';
import StoreNameBadge from './StoreNameBadge';
export type CartLine={id:string;name:string;price:number;quantity:number;variants?:string[];image?:string;stock?:number;publicId?:string;variantId?:number};
export type CartGroup={id:string;name:string;rating?:number;logo?:string;slug?:string;items:CartLine[]};
export default function StorefrontCart({initialGroups=[],onCheckout,onClose,onChange,onProduct,onStore,darkMode}:{initialGroups?:CartGroup[];onCheckout?:(group:CartGroup)=>void;onClose?:()=>void;onChange?:(groups:CartGroup[])=>void;onProduct?:(line:CartLine)=>void;onStore?:(group:CartGroup)=>void;darkMode?:boolean}){
 const [groups,setGroups]=useState(initialGroups);
 const [collapsed,setCollapsed]=useState<string[]>([]);
 const [dark,setDark]=useState(darkMode??(localStorage.getItem('sc_theme')==='dark'));
 useEffect(()=>{if(darkMode!==undefined)setDark(darkMode)},[darkMode]);
 useEffect(()=>{const sync=()=>setDark(document.documentElement.dataset.theme==='dark'||localStorage.getItem('sc_theme')==='dark');window.addEventListener('storage',sync);window.addEventListener('chooneh-theme-change',sync);return()=>{window.removeEventListener('storage',sync);window.removeEventListener('chooneh-theme-change',sync)}},[]);
 useEffect(()=>{onChange?.(groups)},[groups]);
 const [detail,setDetail]=useState<string|null>(null);
 const toggleGroup=(id:string)=>setCollapsed(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
 const change=(gid:string,id:string,quantity:number)=>setGroups(gs=>gs.map(g=>g.id!==gid?g:{...g,items:g.items.map(p=>p.id!==id?p:{...p,quantity:Math.max(1,Math.min(p.stock??9999,quantity))})}));
 const remove=(gid:string,id:string)=>setGroups(gs=>gs.map(g=>g.id!==gid?g:{...g,items:g.items.filter(p=>p.id!==id)}).filter(g=>g.items.length));
 const money=(n:number)=>n.toLocaleString('fa-IR')+' تومان';
 return <div className={'chooneh-cart chsf-page '+(dark?'cart-dark':'')} dir="rtl">
  <ShopHeader theme={dark?'dark':'light'} action="close" onAction={onClose||(()=>window.history.back())} onToggleTheme={()=>{const next=!dark;setDark(next);localStorage.setItem('sc_theme',next?'dark':'light');document.documentElement.dataset.theme=next?'dark':'light';window.dispatchEvent(new Event('chooneh-theme-change'))}}/>
  {!groups.length&&<div className="cart-empty"><ShoppingBag size={38}/><p>سبد خرید شما خالی است.</p></div>}
  {groups.map(g=>{const folded=collapsed.includes(g.id);const total=g.items.reduce((n,p)=>n+p.price*p.quantity,0);return <section className="cart-store" key={g.id}>
   <div className="cart-store-head" onClick={()=>toggleGroup(g.id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleGroup(g.id)}}}><div className="cart-store-identity"><div className="cart-store-badge-wrap" onClick={e=>e.stopPropagation()}><StoreNameBadge name={g.name} href={g.slug?`/store/${encodeURIComponent(g.slug)}`:undefined} className="cart-store-shared-badge" onClick={onStore?()=>onStore(g):undefined} /></div></div><div className="cart-store-actions"><button className="cart-store-trash" aria-label={`حذف محصولات فروشگاه ${g.name}`} onClick={e=>{e.stopPropagation();setGroups(gs=>gs.filter(x=>x.id!==g.id));setDetail(null)}}><Trash2 size={16}/></button><button className="cart-round cart-toggle" onClick={e=>{e.stopPropagation();toggleGroup(g.id)}} aria-label={folded?'باز کردن':'بستن'} aria-expanded={!folded}>{folded?<ChevronDown/>:<ChevronUp/>}</button></div></div>
   {!folded&&<><div className="cart-lines">{g.items.map(p=>{const key=`${g.id}:${p.id}`;const opened=detail===key;return <article className={'cart-line '+(opened?'cart-line-open':'')} key={p.id}>
    <div className="cart-product-row" role="button" tabIndex={0} aria-expanded={opened} aria-label={`نمایش جزئیات ${p.name}`} onClick={()=>setDetail(v=>v===key?null:key)} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();setDetail(v=>v===key?null:key)}}}>
      <span className="cart-product-info"><span className="cart-thumb">{p.image?<img src={p.image} alt=""/>:<Package size={16}/>}</span><span className="cart-product-text">{onProduct?<button type="button" className="cart-product-name-link" title={p.name} onClick={e=>{e.stopPropagation();onProduct(p)}}><span>{p.name}</span><ArrowUpRight size={16} aria-hidden="true"/></button>:<strong title={p.name}>{p.name}</strong>}</span></span>
      <span className="cart-price-and-toggle"><span className="cart-line-price"><strong>{money(p.price*p.quantity)}</strong></span><span className="cart-item-toggle" aria-hidden="true">{opened?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</span></span>
    </div>
    {opened&&<div className="cart-detail-popover"><div className="cart-detail-inline"><div className="cart-detail-controls"><div className="cart-qty"><button aria-label="افزایش تعداد" disabled={p.stock!==undefined&&p.quantity>=p.stock} onClick={()=>change(g.id,p.id,p.quantity+1)}><Plus size={16}/></button><span>{p.quantity.toLocaleString('fa-IR')}</span><button aria-label="کاهش تعداد" disabled={p.quantity<=1} onClick={()=>change(g.id,p.id,p.quantity-1)}><Minus size={16}/></button></div><button className="cart-detail-delete" aria-label="حذف محصول" title="حذف محصول" onClick={()=>{remove(g.id,p.id);setDetail(null)}}><Trash2 size={16}/></button></div>{Boolean(p.variants?.filter(Boolean).length)&&<span className="cart-variant-pill" title={p.variants!.join(' • ')}><SlidersHorizontal className="cart-variant-icon" size={14} aria-hidden="true"/><span className="cart-variant-label">{p.variants!.join(' • ')}</span></span>}</div></div>}
   </article>})}</div><footer className="cart-store-foot"><div className="cart-total-row"><span>مبلغ سبد خرید</span><strong>{money(total)}</strong></div><button className="cart-checkout-button" onClick={()=>onCheckout?.(g)}>پرداخت و ثبت سفارش</button></footer></>}
  </section>})}
 </div>;
}
