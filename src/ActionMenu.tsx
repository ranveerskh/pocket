import {useEffect,useRef,type ReactNode} from 'react';
import {Ellipsis} from 'lucide-react';
import './smooth-studio.css';
export default function ActionMenu({label,children}:{label:string;children:ReactNode}){
  const root=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))root.current?.removeAttribute('open');};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&root.current?.open){root.current.removeAttribute('open');root.current.querySelector('summary')?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[]);
  return <details className="compact-action-menu" ref={root}><summary aria-label={label} title={label}><Ellipsis size={19}/></summary><div className="compact-action-menu-body" onClick={event=>{if((event.target as HTMLElement).closest('button:not(:disabled)'))root.current?.removeAttribute('open');}}>{children}</div></details>;
}
