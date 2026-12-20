import {useEffect,useMemo,useRef,useState} from 'react';
import './horizontal-pinterest-gallery.css';

type Column={items:number[];width:number;heights:number[]};
const GAP=6;
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

/** All images remain in upload order. Columns never exceed the gallery's available height. */
export function packPinterest(ratios:number[],viewportWidth:number,availableHeight:number):Column[]{
 const n=ratios.length;
 if(!n)return [];
 const h=Math.max(90,availableHeight);
 const vw=Math.max(240,viewportWidth);
 const rr=ratios.map(r=>clamp(Number.isFinite(r)&&r>0?r:1,.12,8));
 if(n===1)return [{items:[0],width:vw,heights:[h]}];
 if(n===2){
  // Two photos share the entire available width; widths respond to image ratios.
  const usable=vw-GAP;
  const left=clamp(usable*rr[0]/(rr[0]+rr[1]),usable*.27,usable*.73);
  return [{items:[0],width:left,heights:[h]},{items:[1],width:usable-left,heights:[h]}];
 }
 const cols:Column[]=[];
 let i=0;
 // Adaptive vertical mosaics: every column occupies the full gallery height.
 // Ratios decide whether one, two or three tiles best fit a column.
 while(i<n){
  const remaining=n-i;
  const options=[1,2,3].filter(k=>k<=remaining).map(k=>{
   const group=rr.slice(i,i+k);
   const naturalWidth=(h-GAP*(k-1))/group.reduce((sum,r)=>sum+1/r,0);
   const target=vw*(k===1?.57:k===2?.43:.34);
   const penalty=Math.abs(Math.log(Math.max(1,naturalWidth)/target))+(naturalWidth>vw*.82?.9:0);
   return {k,naturalWidth,penalty};
  });
  const best=options.sort((a,b)=>a.penalty-b.penalty)[0];
  const width=clamp(best.naturalWidth,Math.min(86,vw*.25),vw*.78);
  const weights=rr.slice(i,i+best.k).map(r=>1/r);
  const sum=weights.reduce((a,b)=>a+b,0);
  const heights=weights.map(w=>(h-GAP*(best.k-1))*w/sum);
  cols.push({items:Array.from({length:best.k},(_,j)=>i+j),width,heights});
  i+=best.k;
 }
 return cols;
}
export default function HorizontalPinterestGallery({count,url,name,onOpen}:{count:number;url:(i:number)=>string;name:string;onOpen:(i:number)=>void}){
 const area=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState({w:390,h:280});
 const [ratios,setRatios]=useState<number[]>(()=>Array(count).fill(1));
 const first=url(0);
 useEffect(()=>{
  const node=area.current;if(!node)return;
  const measure=()=>setSize({w:node.clientWidth,h:node.clientHeight});
  measure();const observer=new ResizeObserver(measure);observer.observe(node);
  return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  let alive=true;
  setRatios(Array(count).fill(1));
  Array.from({length:count},(_,i)=>{
   const img=new Image();
   img.onload=()=>{if(alive)setRatios(prev=>{const next=prev.slice();next[i]=img.naturalWidth/Math.max(1,img.naturalHeight);return next})};
   img.src=url(i);
   return img;
  });
  return()=>{alive=false};
 },[count,first]);
 const columns=useMemo(()=>packPinterest(ratios,size.w,size.h),[ratios,size]);
 return <div className={`chpd-pinterest-viewport chpd-pinterest-count-${count===1?'single':count===2?'double':'multi'}`} ref={area} dir="ltr" aria-label="تصاویر محصول؛ برای دیدن عکس‌های بیشتر افقی پیمایش کنید">
  <div className="chpd-pinterest-track">
   {columns.map((column,c)=><div className="chpd-pinterest-column" key={c} style={{width:column.width}}>
    {column.items.map((index,j)=><button type="button" className="chpd-pinterest-image" key={index} style={{height:column.heights[j]}} onClick={()=>onOpen(index)} aria-label={`مشاهده تصویر ${index+1} از ${count}`}>
     <img src={url(index)} alt={`${name}، تصویر ${index+1}`} loading={index<6?'eager':'lazy'} draggable={false} onError={event=>{const image=event.currentTarget;if(index>0&&image.dataset.fallback!=='main'){image.dataset.fallback='main';image.src=url(0)}else image.style.visibility='hidden'}}/>
    </button>)}
   </div>)}
  </div>
 </div>;
}
