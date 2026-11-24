import {useEffect,useMemo,useRef,useState} from 'react';
import {makeMosaicLayout,type MosaicCell} from './mosaic-layout';
import './adaptive-mosaic-gallery.css';

/** Product photos are always placed before the remaining decorative shapes. */
export default function AdaptiveMosaicGallery({count,url,name,onOpen,seed}:{count:number;url:(i:number)=>string;name:string;onOpen:(i:number)=>void;seed:string}){
 const scroller=useRef<HTMLDivElement>(null);
 const [ratios,setRatios]=useState<number[]|null>(null);
 const firstUrl=url(0);
 useEffect(()=>{
  let cancelled=false;
  setRatios(null);
  // The gallery is revealed after intrinsic sizes are known, so thumbnails
  // don't visibly shuffle while a product's assets are loading.
  Promise.all(Array.from({length:count},(_,i)=>new Promise<number>(resolve=>{
   const probe=new Image();
   probe.onload=()=>resolve(probe.naturalWidth/Math.max(1,probe.naturalHeight));
   probe.onerror=()=>resolve(1);
   probe.src=url(i);
  }))).then(all=>{if(!cancelled)setRatios(all)});
  return ()=>{cancelled=true};
 },[count,firstUrl]);
 const layout=useMemo(()=>makeMosaicLayout(ratios||Array(count).fill(1),seed),[ratios,count,seed]);
 const tileStyle=(p:MosaicCell)=>({gridColumn:`${p.x+1} / span ${p.w}`,gridRow:`${p.y+1} / span ${p.h}`});
 useEffect(()=>{if(scroller.current)scroller.current.scrollLeft=0},[seed]);
 return <div ref={scroller} className="chpd-mosaic-scroll" dir="ltr" tabIndex={layout.cols>4?0:-1} aria-label="گالری تصاویر محصول؛ پیمایش افقی از چپ به راست">
  <div className="chpd-mosaic-grid" style={{'--mosaic-cols':layout.cols} as React.CSSProperties} aria-busy={ratios===null}>
   {ratios===null ? <div className="chpd-mosaic-loading" aria-hidden="true"><img src={firstUrl} alt="" draggable={false}/></div> : <>
    {layout.fillers.map((f,i)=>f.path?
     <div key={`f-${i}`} className="chpd-mosaic-fill chpd-mosaic-fill-path" style={tileStyle(f)} aria-hidden="true">
      <svg viewBox={`0 0 ${f.w*107-7} ${f.h*107-7}`} preserveAspectRatio="none" focusable="false"><path d={f.path}/></svg>
     </div>:
     <div key={`f-${i}`} className="chpd-mosaic-fill" style={tileStyle(f)} aria-hidden="true"/>
    )}
    {layout.photos.map(photo=><button type="button" key={photo.index} className="chpd-mosaic-photo" style={tileStyle(photo)} onClick={()=>onOpen(photo.index)} aria-label={`بزرگ‌نمایی تصویر ${photo.index+1} از ${count}`}>
      <img src={url(photo.index)} alt={`${name}، تصویر ${photo.index+1}`} draggable={false} loading={photo.index<6?'eager':'lazy'}/>
     </button>)}
   </>}
  </div>
 </div>;
}
