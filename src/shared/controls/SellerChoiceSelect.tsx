import {useEffect, useRef, useState} from 'react';
import {ChevronDown, Check} from 'lucide-react';

// Seller dashboard ChoiceSelect markup; portal the menu so checkout containers
// and the mobile viewport cannot clip the expanded options.
export function SellerChoiceSelect({value,onChange,options,placeholder='انتخاب کنید'}:{value:string;onChange:(value:string)=>void;options:{value:string;label:string}[];placeholder?:string}){
 const [open,setOpen]=useState(false);
 const rootRef=useRef<HTMLDivElement>(null);
 const menuRef=useRef<HTMLDivElement>(null);
 const current=options.find(x=>x.value===value);
 useEffect(()=>{
  if(!open)return;
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)};
  document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('keydown',escape)};
 },[open]);
 // Keep the seller ChoiceSelect structure, but expand the menu in document flow.
 // A fixed portal overlaps the address form on mobile and may appear far from the trigger.
 return <div className="choiceSelect" ref={rootRef}><button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}><span>{current?.label||placeholder}</span><ChevronDown size={18}/></button>{open&&<div ref={menuRef} className="choiceMenu chco-shipping-inline" dir="rtl" role="listbox">{options.map(x=><button type="button" role="option" aria-selected={x.value===value} key={x.value} className={x.value===value?'selected':''} onClick={()=>{onChange(x.value);setOpen(false)}}>{x.label}{x.value===value&&<Check size={16}/>}</button>)}</div>}</div>;
}
