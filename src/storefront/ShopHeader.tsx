import {useState, type ReactNode} from 'react';
import {Moon,Sun,ShoppingBag,X} from 'lucide-react';
import './storefront.css';

function ShopIconButton({children,label,onClick}:{children:ReactNode;label:string;onClick?:()=>void}){
 return <button className="chsf-icon" aria-label={label} title={label} type="button" onClick={onClick}>{children}</button>;
}
/** One header used by the storefront and the cart; identical DOM and CSS. */
export default function ShopHeader({theme,onToggleTheme,onAction,action='cart'}:{theme:'light'|'dark';onToggleTheme:()=>void;onAction?:()=>void;action?:'cart'|'close'}){
 const [menuOpen,setMenuOpen]=useState(false);
 return <header className="chsf-header">
  <div className="chsf-header-side chsf-header-right chsf-menu-anchor"><ShopIconButton label="منوی فروشگاه" onClick={()=>setMenuOpen(v=>!v)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M10 16h10"/></svg></ShopIconButton>
   {menuOpen&&<div className="chsf-menu-panel"><button type="button" onClick={()=>{onToggleTheme();setMenuOpen(false)}}>{theme==='light'?<Moon size={19}/>:<Sun size={19}/>}<span>{theme==='light'?'حالت تاریک':'حالت روشن'}</span></button></div>}
  </div>
  <a href="#chsf-top" className="chsf-brand chsf-seller-brand" aria-label="چونه؛ ابتدای فروشگاه"><img src="/chooneh.svg" alt="چونه" className="chsf-platform-logo"/></a>
  <div className="chsf-header-side chsf-header-left"><ShopIconButton label={action==='cart'?'سبد خرید':'بستن سبد خرید'} onClick={onAction}>{action==='cart'?<ShoppingBag/>:<X/>}</ShopIconButton></div>
 </header>;
}
