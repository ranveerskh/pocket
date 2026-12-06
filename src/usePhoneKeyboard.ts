import {useEffect, useState} from 'react';
export function usePhoneKeyboard() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    let baseline = viewport?.height || window.innerHeight;
    const update = () => {
      const element = document.activeElement as HTMLElement | null;
      const editing = !!element?.matches('textarea,input:not([type=checkbox]):not([type=radio]),[contenteditable=true]');
      if (!editing) baseline = Math.max(baseline, viewport?.height || window.innerHeight);
      const height = viewport?.height || window.innerHeight;
      setOpen(window.matchMedia('(max-width: 760px)').matches && editing && baseline - height > 140);
    };
    const rotate = () => { baseline = viewport?.height || window.innerHeight; update(); };
    viewport?.addEventListener('resize', update); document.addEventListener('focusin', update); document.addEventListener('focusout', update); window.addEventListener('orientationchange', rotate);
    return () => { viewport?.removeEventListener('resize', update); document.removeEventListener('focusin', update); document.removeEventListener('focusout', update); window.removeEventListener('orientationchange', rotate); };
  }, []);
  return open;
}
