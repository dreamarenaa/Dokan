import type {MouseEvent} from 'react';
import {ArrowUpRight,Store} from 'lucide-react';
import './store-name-badge.css';

type StoreNameBadgeProps = {
  name: string;
  href?: string | null;
  onClick?: () => void;
  className?: string;
};

/** Shared store-name link used by product and cart screens. */
export default function StoreNameBadge({name,href,onClick,className=''}:StoreNameBadgeProps){
  const classes = ['chsf-cover-name','ch-store-name-badge',className].filter(Boolean).join(' ');
  const content = <><Store size={16} aria-hidden="true"/><span className="ch-store-name-badge__label">{name}</span>{href&&<ArrowUpRight size={15} aria-hidden="true"/>}</>;
  if(!href)return <span className={classes}>{content}</span>;
  const handleClick=(event:MouseEvent<HTMLAnchorElement>)=>{
    if(onClick){event.preventDefault();event.stopPropagation();onClick();}
  };
  return <a className={classes} href={href} onClick={handleClick}>{content}</a>;
}
