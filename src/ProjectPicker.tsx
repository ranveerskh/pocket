import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Plus, X} from 'lucide-react';
import type {Folder} from './vault';
import {recentProjects, type RecentProjects, type ProjectOrder} from './mobile-model';
type Props = {folders: Folder[]; value: string; recent: RecentProjects; order?:ProjectOrder; disabled?: boolean; runningFolders?: string[]; label: string; onChange: (id: string) => void; onCreate: (name: string) => void};
export default function ProjectPicker(p: Props) {
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [error, setError] = useState('');
  const dialog = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; dialog.current?.querySelector('input')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') { const fields = Array.from(dialog.current?.querySelectorAll<HTMLElement>('input,button:not(:disabled)') || []), first = fields[0], last = fields.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key); previous?.focus({preventScroll: true}); };
  }, [open]);
  return <><label className="workspace-project-select project-picker"><select aria-label={p.label} value={p.value} disabled={p.disabled} onChange={e => { if (e.target.value === '__new_project__') { setName(''); setError(''); setOpen(true); } else p.onChange(e.target.value); }}>
    <option value="__new_project__">＋ New project</option><option value="">Unfiled{p.runningFolders?.includes('') ? ' · Running' : ''}</option>
    {recentProjects(p.folders, p.recent,p.order).map(folder => <option key={folder.id} value={folder.id}>{folder.name}{p.runningFolders?.includes(folder.id) ? ' · Running' : ''}</option>)}
  </select></label>{open && createPortal(<div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}><form ref={dialog} className="panel new-project-dialog" role="dialog" aria-modal="true" aria-label="New project" onSubmit={e => { e.preventDefault(); if (p.disabled) return; try { if (!name.trim()) throw Error('Enter a project name.'); p.onCreate(name.trim().slice(0, 60)); setOpen(false); } catch (e) { setError((e as Error).message); } }}>
    <header><h2>New project</h2><button type="button" className="icon-button" aria-label="Close new project" onClick={() => setOpen(false)}><X size={20}/></button></header>
    <label className="field-label" htmlFor="new-project-name">Project name</label><input id="new-project-name" maxLength={60} value={name} onChange={e => setName(e.target.value)}/>
    <p>Your current draft is saved. The new project starts with a fresh prompt and references.</p>{error && <p className="error" role="alert">{error}</p>}
    <button className="button primary" disabled={p.disabled || !name.trim()}><Plus size={16}/>Create project</button>
  </form></div>, document.body)}</>;
}
