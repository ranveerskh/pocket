import {useCallback, useEffect, useRef, useState} from 'react';
import {listReferenceCopies, REFERENCE_COPY_EVENT, type ReferenceCopy} from './reference-copies';
import {storageMessage} from './media-db';
export function useReferenceCopies() {
  const [copies, setCopies] = useState<ReferenceCopy[]>([]), [error, setError] = useState('');
  const alive = useRef(false), revision = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const next = await listReferenceCopies();
      if (alive.current && ticket === revision.current) { setCopies(next); setError(''); }
    } catch (e) { if (alive.current && ticket === revision.current) setError(storageMessage(e)); }
  }, []);
  useEffect(() => {
    alive.current = true; void refresh();
    const changed = () => { void refresh(); }, visible = () => { if (!document.hidden) void refresh(); };
    window.addEventListener(REFERENCE_COPY_EVENT, changed);
    document.addEventListener('visibilitychange', visible);
    return () => { alive.current = false; revision.current++; window.removeEventListener(REFERENCE_COPY_EVENT, changed); document.removeEventListener('visibilitychange', visible); };
  }, [refresh]);
  return {copies, error, refresh};
}
