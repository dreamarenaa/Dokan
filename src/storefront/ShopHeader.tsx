import {useState, type ReactNode} from 'react';
import {Moon,Sun,ShoppingBag,X,UserRound,ArrowLeft,Headset,House} from 'lucide-react';
import './storefront.css';
import {openCustomerProfileMenu} from './CustomerProfileMenu';

function ShopIconButton({children,label,onClick}:{children:ReactNode;label:string;onClick?:()=>void}){
 return <button className="chsf-icon" aria-label={label} title={label} type="button" onClick={onClick}>{children}</button>;
}
/** One header used by the storefront and the cart; identical DOM and CSS. */
export default function ShopHeader({theme,onToggleTheme,onAction,onCart,showCheckoutCart=false,action='cart',showBack=true,onSupport,supportOpen=false,onHome,sellerMenu,sellerNotifications}:{theme:'light'|'dark';onToggleTheme:()=>void;onAction?:()=>void;onCart?:()=>void;showCheckoutCart?:boolean;showBack?:boolean;onSupport?:()=>void;supportOpen?:boolean;onHome?:()=>void;action?:'cart'|'close';sellerMenu?:()=>void;sellerNotifications?:ReactNode}){
 const [menuOpen,setMenuOpen]=useState(false);
 if(sellerMenu)return <header className="chsf-header sellerSharedHeader"><div className="chsf-header-side chsf-header-right"><ShopIconButton label="منو" onClick={sellerMenu}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M10 16h10"/></svg></ShopIconButton></div><div className="chsf-brand chsf-seller-brand"><img src={theme==='light'?'/light.svg':'/night.svg'} alt="دکان" className="chsf-platform-logo"/></div><div className="chsf-header-side chsf-header-left">{sellerNotifications}<ShopIconButton label={theme==='light'?'حالت تاریک':'حالت روشن'} onClick={onToggleTheme}>{theme==='light'?<Moon/>:<Sun/>}</ShopIconButton></div></header>;
 return <header className="chsf-header">
  {action==='close'?<>
   <div className="chsf-header-side chsf-header-right chsf-cart-profile">{onSupport?<button id="chsf-support-button" className="chsf-icon dokan-support-trigger" type="button" aria-label="پشتیبانی" aria-expanded={supportOpen} aria-controls="chsf-support-panel" onClick={onSupport}><Headset/></button>:onHome?<ShopIconButton label="بازگشت به فروشگاه" onClick={onHome}><House/></ShopIconButton>:<ShopIconButton label="پروفایل" onClick={openCustomerProfileMenu}><UserRound/></ShopIconButton>}{showCheckoutCart&&<ShopIconButton label="سبد خرید" onClick={onCart}><ShoppingBag/></ShopIconButton>}</div>
   <div className="chsf-brand chsf-seller-brand"><img src={theme==='light'?'/light.svg':'/night.svg'} alt="دکان" className="chsf-platform-logo"/></div>
   <div className="chsf-header-side chsf-header-left chsf-cart-header-left">
    {onSupport&&<ShopIconButton label="پروفایل" onClick={openCustomerProfileMenu}><UserRound/></ShopIconButton>}
    <ShopIconButton label={theme==='light'?'حالت تاریک':'حالت روشن'} onClick={onToggleTheme}>{theme==='light'?<Moon/>:<Sun/>}</ShopIconButton>
    {showBack&&<ShopIconButton label="بازگشت" onClick={onAction}><ArrowLeft/></ShopIconButton>}
   </div>
  </>:<>
   <div className="chsf-header-side chsf-header-right chsf-menu-anchor"><ShopIconButton label="منوی فروشگاه" onClick={()=>setMenuOpen(v=>!v)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 8h16M10 16h10"/></svg></ShopIconButton>
    {menuOpen&&<div className="chsf-menu-panel"><button type="button" onClick={()=>{onToggleTheme();setMenuOpen(false)}}>{theme==='light'?<Moon size={19}/>:<Sun size={19}/>}<span>{theme==='light'?'حالت تاریک':'حالت روشن'}</span></button></div>}
   </div>
   <div className="chsf-brand chsf-seller-brand"><img src="/dokan.svg" alt="دکان" className="chsf-platform-logo"/></div>
   <div className="chsf-header-side chsf-header-left"><ShopIconButton label={action==='cart'?'سبد خرید':'بستن سبد خرید'} onClick={onAction}>{action==='cart'?<ShoppingBag/>:<X/>}</ShopIconButton></div>
  </>}
 </header>;
}
