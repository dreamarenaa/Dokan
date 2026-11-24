import type { ReactNode } from 'react';
import './dokan-badges.css';
/** Saved only. Do not import in storefront or seller until approved. */
type Variant = 'default' | 'compact' | 'stock' | 'cover';
type Props = { children:ReactNode; variant?:Variant; disabled?:boolean; href?:string; className?:string; title?:string };
export function DokanBadge({children,variant='default',disabled=false,href,className='',title}:Props){
 const classes=['dokan-badge',`dokan-badge--${variant}`,disabled?'dokan-badge--disabled':'',href&&!disabled?'dokan-badge--link':'',className].filter(Boolean).join(' ');
 if(href&&!disabled) return <a className={classes} href={href} title={title} target="_blank" rel="noopener noreferrer">{children}</a>;
 return <span className={classes} title={title} aria-disabled={disabled||undefined}>{children}</span>;
}
