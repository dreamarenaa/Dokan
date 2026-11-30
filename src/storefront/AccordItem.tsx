import type {ReactNode, ComponentType, CSSProperties} from 'react';
import {ChevronDown, ChevronUp, CircleHelp} from 'lucide-react';

/** Shared store and product description accordion. */
export default function AccordItem({title,content,expanded,toggle,disabled,icon:Icon=CircleHelp,style}: {title:string;content:ReactNode;expanded:boolean;toggle:()=>void;disabled:boolean;icon?:ComponentType<{size?:number}>;style?:CSSProperties}) {
 return <section className={'chsf-accordion'+(expanded?' is-open':'')+(disabled?' is-disabled':'')} style={style}>
  <button type="button" className="chsf-accordion-trigger" aria-expanded={expanded} disabled={disabled} onClick={toggle}>
   <span className="chsf-accordion-title"><span className="chsf-dot"><Icon/></span>{title}</span>
   <span className="chsf-accordion-chevron">{expanded?<ChevronUp/>:<ChevronDown/>}</span>
  </button>
  {expanded&&<div className="chsf-accordion-content">{content}</div>}
 </section>;
}
