import {useEffect,useState} from 'react';
/** Keep ticking inside the small view that displays a clock, not Studio. */
export function useClock(active:boolean) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(!active)return;
    const tick=()=>{if(!document.hidden)setNow(Date.now());};
    tick();const timer=setInterval(tick,1000);
    document.addEventListener('visibilitychange',tick);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[active]);
  return now;
}
