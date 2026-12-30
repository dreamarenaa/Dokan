import React, { useEffect, useId, useRef } from 'react';
import './SnowOnBorder.css';

const DURATION = 240000;
const SESSION_KEY = 'dream-arena-snow-start-v1';
let memoryStart = 0;
function sessionStart() {
  if (memoryStart) return memoryStart;
  try {
    const saved = Number(sessionStorage.getItem(SESSION_KEY));
    memoryStart = saved > 0 && saved <= Date.now() ? saved : Date.now();
    sessionStorage.setItem(SESSION_KEY, String(memoryStart));
  } catch { memoryStart = Date.now(); }
  return memoryStart;
}
const smooth = (n: number) => {
  const x = Math.max(0, Math.min(1, n));
  return x*x*(3-2*x);
};
type Point = { x: number; y: number; nx: number; ny: number };
function curve(points: number[][], first: boolean) {
  if (!points.length) return '';
  let d = (first ? 'M' : 'L') + points[0].join(',');
  for (let i=1;i<points.length-1;i++) {
    const a=points[i], b=points[i+1];
    d += ' Q'+a.join(',')+' '+(a[0]+b[0])/2+','+(a[1]+b[1])/2;
  }
  return d+' L'+points[points.length-1].join(',');
}

// The ribbon follows the border's circular corners in CSS pixels.
function borderPoints(w: number): Point[] {
  const r=Math.min(26,w/4), points: Point[]=[];
  const add=(x:number,y:number,nx:number,ny:number)=>points.push({x,y,nx,ny});
  for(let i=0;i<5;i++) add(.5,r+5-i,-1,0);
  for(let i=0;i<=24;i++) {
    const a=Math.PI+i*Math.PI/48;
    add(r+Math.cos(a)*(r-.5),r+Math.sin(a)*(r-.5),Math.cos(a),Math.sin(a));
  }
  const count=Math.max(1,Math.ceil((w-2*r)/2));
  for(let i=1;i<count;i++) add(r+(w-2*r)*i/count,.5,0,-1);
  for(let i=0;i<=24;i++) {
    const a=1.5*Math.PI+i*Math.PI/48;
    add(w-r+Math.cos(a)*(r-.5),r+Math.sin(a)*(r-.5),Math.cos(a),Math.sin(a));
  }
  for(let i=1;i<=5;i++) add(w-.5,r+i,1,0);
  return points;
}

export default function SnowOnBorder() {
  const ref=useRef<SVGSVGElement>(null);
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  useEffect(()=>{
    const svg=ref.current, parent=svg?.parentElement;
    if(!svg || !parent) return;
    const body=svg.querySelector<SVGPathElement>('[data-snow-body]')!;
    const shade=svg.querySelector<SVGPathElement>('[data-snow-shade]')!;
    const light=svg.querySelector<SVGPathElement>('[data-snow-light]')!;
    const flakes=svg.querySelector<SVGGElement>('[data-snow-flakes]')!;
    const start=sessionStart();
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let points: Point[]=[], frame=0, last=-1, width=0;
    const draw=(now:number)=>{
      const p=reduced.matches ? 1 : Math.min(1,Math.max(0,(Date.now()-start)/DURATION));
      svg.style.opacity=String(smooth(p/.07));
      const outer:number[][]=[], inner:number[][]=[], highlights:number[][]=[];
      points.forEach((v,i)=>{
        const t=i/(points.length-1);
        const onset=.015+.10*(.5+.5*Math.sin(t*23+1.3))+.06*(.5+.5*Math.sin(t*49+2));
        const growth=smooth((p-onset)/(1-onset));
        const ends=smooth(t/.055)*smooth((1-t)/.055);
        const depth=(5.8+1.6*Math.sin(t*21)+1.15*Math.sin(t*43+1)+.55*Math.sin(t*103+2))*growth*ends;
        const inside=1.7*growth*ends;
        outer.push([v.x+v.nx*depth,v.y+v.ny*depth]);
        inner.push([v.x-v.nx*inside,v.y-v.ny*inside]);
        highlights.push([v.x+v.nx*depth*.7,v.y+v.ny*depth*.7]);
      });
      const d=curve(outer,true)+curve(inner.reverse(),false)+' Z';
      body.setAttribute('d',d); shade.setAttribute('d',d);
      light.setAttribute('d',curve(highlights,true));
      light.style.opacity=String(.5*smooth(p/.3));
      flakes.style.opacity=p>=1 || reduced.matches ? '0' : String(smooth(p/.03));
      last=now;
    };
    const resize=()=>{
      const w=svg.getBoundingClientRect().width;
      if(w<60 || Math.abs(w-width)<.5) return;
      width=w; points=borderPoints(w);
      svg.setAttribute('viewBox','0 0 '+w+' 48');
      flakes.replaceChildren();
      for(let i=0;i<10;i++){
        const point=points[Math.floor((i+.5)/10*(points.length-1))];
        const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');
        circle.setAttribute('cx',String(point.x));
        circle.setAttribute('cy',String(point.y));
        circle.setAttribute('r',String(1+((i*7)%5)*.24));
        circle.setAttribute('class','border-snow-flake');
        circle.style.animationDelay=(-i*1.17)+'s';
        circle.style.animationDuration=(4.8+(i%4)*.7)+'s';
        flakes.appendChild(circle);
      }
      draw(performance.now());
    };
    const tick=(now:number)=>{
      if(now-last>250) draw(now);
      if(!reduced.matches && Date.now()-start<DURATION) frame=requestAnimationFrame(tick);
    };
    const restart=()=>{
      cancelAnimationFrame(frame);
      draw(performance.now());
      if(!reduced.matches && Date.now()-start<DURATION) frame=requestAnimationFrame(tick);
    };
    const observer=new ResizeObserver(resize);
    observer.observe(parent); resize(); restart();
    reduced.addEventListener('change',restart);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);reduced.removeEventListener('change',restart);};
  },[]);
  return <svg ref={ref} className="snow-on-border" aria-hidden="true" focusable="false" preserveAspectRatio="none">
    <defs>
      <linearGradient id={'snow-'+id} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#ffffff"/><stop offset=".45" stopColor="#f8fcff"/>
        <stop offset=".8" stopColor="#dcecf8"/><stop offset="1" stopColor="#acc8df"/>
      </linearGradient>
    </defs>
    <path data-snow-shade fill="#7090b8" opacity=".23" transform="translate(0 1.5)"/>
    <path data-snow-body fill={'url(#snow-'+id+')'}/>
    <path data-snow-light fill="none" stroke="#fff" strokeWidth="1.1" strokeLinecap="round"/>
    <g data-snow-flakes fill="#f3faff"/>
  </svg>;
}
