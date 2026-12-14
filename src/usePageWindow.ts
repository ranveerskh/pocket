import {useEffect,useRef,useState} from 'react';
export function usePageWindow(key:string,total:number,size=24) {
  const [limit,setLimit]=useState(size),more=useRef<HTMLDivElement>(null);
  useEffect(()=>{setLimit(size);},[key,size]);
  useEffect(()=>{
    if(limit>=total||!more.current||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();setLimit(n=>Math.min(total,n+size));}},{rootMargin:'240px'});
    observer.observe(more.current);return()=>observer.disconnect();
  },[limit,total,size,key]);
  return {limit,more,showMore:()=>setLimit(n=>Math.min(total,n+size))};
}
