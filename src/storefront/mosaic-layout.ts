/** Chooneh mosaic layout: four REAL rows, left-to-right chronological images.
 * All geometry is expressed as integer grid cells; decorative shapes are
 * calculated only after every product image has a reserved location.
 */
export type MosaicCell = {x:number;y:number;w:number;h:number};
export type MosaicPhoto = MosaicCell & {index:number};
export type MosaicFiller = MosaicCell & {cells:[number,number][]; path?:string};
export type MosaicLayout = {photos:MosaicPhoto[];fillers:MosaicFiller[];cols:number};

const WIDTH = 4;
const safeRatio=(r:number)=>Number.isFinite(r) && r>0 ? Math.max(.08,Math.min(12,r)) : 1;
const hash=(input:string)=>{let h=2166136261;for(let i=0;i<input.length;i++){h^=input.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0};
const inRange=(x:number,y:number)=>x>=0&&y>=0&&y<WIDTH;

type Shape={w:number;h:number;cost:number};
function optionsFor(ratio:number,index:number):Shape[]{
 const r=safeRatio(ratio);
 if(r<.36)return [{w:1,h:4,cost:index%6===0?0:1},{w:1,h:3,cost:1.4},{w:1,h:2,cost:2.4},{w:2,h:4,cost:index%6===0?1.3:0},{w:2,h:3,cost:3.8}];
 if(r<.84)return [{w:2,h:4,cost:index%5===0?0:3.3},{w:1,h:2,cost:0},{w:1,h:3,cost:1.5},{w:2,h:3,cost:2.2},{w:2,h:2,cost:3},{w:1,h:4,cost:2.2}];
 if(r>2.8)return [{w:4,h:1,cost:index%6===0?0:1.4},{w:3,h:1,cost:.6},{w:2,h:1,cost:1.9},{w:4,h:2,cost:2.8}];
 if(r>1.24)return [{w:4,h:2,cost:index%5===0?0:3.2},{w:2,h:1,cost:0},{w:3,h:1,cost:1.1},{w:4,h:1,cost:1.9},{w:2,h:2,cost:2.2}];
 return [{w:2,h:2,cost:0},{w:1,h:1,cost:2.9},{w:3,h:3,cost:3.4},{w:2,h:1,cost:3.5},{w:1,h:2,cost:3.5}];
}

/** A connected filler polyomino becomes one rounded path, with no interior lines. */
function roundedPath(cells:[number,number][]):string{
 const occupied=new Set(cells.map(([x,y])=>`${x},${y}`));
 type Edge={a:[number,number];b:[number,number]};
 const edges:Edge[]=[];
 const has=(x:number,y:number)=>occupied.has(`${x},${y}`);
 for(const [x,y] of cells){
  if(!has(x,y-1))edges.push({a:[x,y],b:[x+1,y]});
  if(!has(x+1,y))edges.push({a:[x+1,y],b:[x+1,y+1]});
  if(!has(x,y+1))edges.push({a:[x+1,y+1],b:[x,y+1]});
  if(!has(x-1,y))edges.push({a:[x,y+1],b:[x,y]});
 }
 const next=new Map(edges.map(e=>[e.a.join(','),e.b]));
 const start=edges[0]?.a;
 if(!start)return '';
 const pts:[number,number][]=[];
 let point=start;
 do{pts.push(point);const candidate=next.get(point.join(','));if(!candidate)break;point=candidate}while(point.join(',')!==start.join(',')&&pts.length<32);
 // An internal joined boundary includes the shared cell gap; only outside
 // edges retain the actual 7px gap from other independent shapes.
 const scale=107,gap=7;
 const toPx=([x,y]:[number,number]):[number,number]=>[x*scale-(x>0?gap:0),y*scale-(y>0?gap:0)];
 const points=pts.map(toPx);
 const rad=13;
 const fmt=(n:number)=>Number(n.toFixed(2));
 const corners=points.map((p,i)=>{
  const prev=points[(i+points.length-1)%points.length],nextp=points[(i+1)%points.length];
  const a:[number,number]=[prev[0]-p[0],prev[1]-p[1]],b:[number,number]=[nextp[0]-p[0],nextp[1]-p[1]];
  const al=Math.hypot(...a),bl=Math.hypot(...b),rr=Math.min(rad,al/2,bl/2);
  return {p,before:[fmt(p[0]+a[0]/al*rr),fmt(p[1]+a[1]/al*rr)],after:[fmt(p[0]+b[0]/bl*rr),fmt(p[1]+b[1]/bl*rr)]};
 });
 let path=`M ${corners[corners.length-1].after.join(' ')}`;
 for(const c of corners)path+=` L ${c.before.join(' ')} Q ${c.p.join(' ')} ${c.after.join(' ')}`;
 return path+' Z';
}

function makeFillers(occupied:boolean[][],cols:number,seed:string):MosaicFiller[]{
 const used=new Set<string>();
 const blocked=(x:number,y:number)=>Boolean(occupied[y]?.[x])||used.has(`${x},${y}`);
 const result:MosaicFiller[]=[];
 const groups:[number,number][][]=[
  [[0,0],[1,0],[0,1]], [[0,0],[1,0],[1,1]],
  [[0,0],[0,1],[1,1]], [[0,0],[0,1],[-1,1]],
  [[0,0],[1,0]], [[0,0],[0,1]],
  [[0,0],[1,0],[0,1],[1,1]], [[0,0]],
 ];
 // Left-to-right, top-to-bottom, individual and united shapes coexist.
 for(let x=0;x<cols;x++)for(let y=0;y<WIDTH;y++){
  if(blocked(x,y))continue;
  const priority=hash(`${seed}|${x}|${y}|${result.length}`)%7;
  const ordered=priority===0?[6,4,5,7,0,1,2,3]:
   priority===1?[4,0,1,2,3,5,7,6]:
   priority===2?[5,2,0,1,3,4,7,6]:
   priority===3?[0,4,5,1,2,3,7,6]:
   priority===4?[7,5,4,0,1,2,3,6]:
   priority===5?[1,3,5,4,0,2,7,6]:[2,5,4,0,1,3,7,6];
  let chosen:[[number,number],...(number[])[]]|null=null;
  for(const idx of ordered){
   const shape=groups[idx];
   if(shape.every(([dx,dy])=>inRange(x+dx,y+dy)&&x+dx<cols&&!blocked(x+dx,y+dy))){chosen=shape as [[number,number],...(number[])[]];break}
  }
  if(!chosen)chosen=[[0,0]];
  const abs=chosen.map(([dx,dy]):[number,number]=>[x+dx,y+dy]);
  for(const [cx,cy] of abs)used.add(`${cx},${cy}`);
  const minX=Math.min(...abs.map(v=>v[0])),minY=Math.min(...abs.map(v=>v[1]));
  const maxX=Math.max(...abs.map(v=>v[0])),maxY=Math.max(...abs.map(v=>v[1]));
  const w=maxX-minX+1,h=maxY-minY+1;
  const local=abs.map(([cx,cy]):[number,number]=>[cx-minX,cy-minY]);
  result.push({x:minX,y:minY,w,h,cells:local,path:local.length>2&&local.length<w*h?roundedPath(local):undefined});
 }
 return result;
}

export function makeMosaicLayout(ratios:number[],seed='product'):MosaicLayout{
 const n=ratios.length;
 const photos:MosaicPhoto[]=[];
 const occupied:boolean[][]=Array.from({length:WIDTH},()=>[]);
 let usedCols=0;
 const fits=(x:number,y:number,w:number,h:number)=>{
  if(y<0||y+h>WIDTH)return false;
  for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)if(occupied[yy][xx])return false;
  return true;
 };
 const place=(index:number,x:number,y:number,w:number,h:number)=>{
  if(!fits(x,y,w,h))throw new Error('Overlapping Chooneh mosaic tiles');
  photos.push({index,x,y,w,h});
  for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)occupied[yy][xx]=true;
  usedCols=Math.max(usedCols,x+w);
 };
 if(n===1){
  const r=safeRatio(ratios[0]);
  if(r<.27)place(0,0,0,1,4);
  else if(r<.58)place(0,0,0,2,4);
  else if(r<.84)place(0,0,0,3,4);
  else if(r>3.5)place(0,0,0,4,1);
  else if(r>1.55)place(0,0,0,4,2);
  else if(r>1.17)place(0,0,0,4,3);
  else place(0,0,0,4,4);
 }else if(n===2){
  const a=safeRatio(ratios[0]),b=safeRatio(ratios[1]);
  if(a<.85 && b<.85){place(0,0,0,2,4);place(1,2,0,2,4)}
  else if(a>1.25 && b>1.25){place(0,0,0,4,2);place(1,0,2,4,2)}
  else if(a<.85){place(0,0,0,2,4);place(1,2,0,2,2)}
  else if(b<.85){place(0,0,0,4,2);place(1,0,2,2,2)}
  else{place(0,0,0,2,2);place(1,2,0,2,2)}
 }else if(n>2){
  let lastX=0;
  for(let i=0;i<n;i++){
   const r=safeRatio(ratios[i]);
   if(i===0){
    if(r<.35)place(i,0,0,1,4);
    else if(r<.85)place(i,0,0,2,4);
    else if(r>2.8)place(i,0,0,4,1);
    else if(r>1.25)place(i,0,0,4,2);
    else place(i,0,0,2,2);
    continue;
   }
   // Positions never move backwards horizontally; each photo follows its
   // predecessor instead of reappearing in an earlier mosaic column.
   const shapes=optionsFor(r,i);
   let best:{x:number;y:number;w:number;h:number;score:number}|undefined;
   for(let x=lastX;x<=usedCols+3;x++)for(let y=0;y<WIDTH;y++)for(const s of shapes){
    if(!fits(x,y,s.w,s.h))continue;
    const mismatch=Math.abs(Math.log((s.w/s.h)/r));
    const compact=x<=usedCols?0:2.5;
    const jitter=(hash(`${seed}/${i}/${x}/${y}`)%17)/600;
    const score=x*1.4+y*.15+s.cost*1.8+mismatch*.85+compact+jitter;
    if(!best||score<best.score)best={x,y,w:s.w,h:s.h,score};
   }
   if(!best)throw new Error('No mosaic placement found');
   place(i,best.x,best.y,best.w,best.h);
   lastX=best.x;
  }
 }
 const cols=Math.max(WIDTH,usedCols);
 const fillers=makeFillers(occupied,cols,`${seed}|${ratios.map(r=>Math.round(safeRatio(r)*10)).join('-')}`);
 return {photos,fillers,cols};
}
