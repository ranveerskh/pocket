import ActionMenu from './ActionMenu';
import {useEffect, useRef, useState} from 'react';
import {HardDrive, Upload, Trash2, Download} from 'lucide-react';
import {cacheUploadedReference, copyForCharacter, deleteReferenceCopies, getReferenceCopy, hasCompleteReferenceCopy, setReferenceCollection, type ReferenceCopy} from './reference-copies';
import {restoreReferenceCopy} from './reference-import';
import {storageMessage} from './media-db';
import {localId} from './gallery-model';
import type {Character} from './reference-model';
import ReferenceMedia from './ReferenceMedia';
import './reference-copies.css';
type Props = {copies: ReferenceCopy[]; storageError: string; characters: Character[]; base: string; connected: boolean; disabled: boolean; locked: boolean; onSave: (character: Character) => void; onBusy: (busy: boolean) => void};
export default function DeviceReferenceCopies(props: Props) {
  const [query,setQuery]=useState(''),[collection,setCollection]=useState(''),[chosen,setChosen]=useState<string[]>([]);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [error, setError] = useState(''), [names, setNames] = useState<Record<string, string>>({});
  const running = useRef(false), alive = useRef(true), abort = useRef<AbortController | null>(null), live = useRef(props); live.current = props;
  useEffect(() => { alive.current = true; return () => { alive.current = false; abort.current?.abort(); props.onBusy(false); }; }, [props.onBusy]);
  useEffect(() => { abort.current?.abort(); setNote(''); setError(''); }, [props.base, props.connected, props.locked]);
  const blocked = props.disabled || props.locked || busy;
  const current = props.characters.filter(character => character.base === props.base);
  const missing = current.filter(character => !hasCompleteReferenceCopy(copyForCharacter(props.copies, character), character));
  const notOnPod = props.copies.filter(copy => !current.some(character => copy.characterIds.includes(character.id)));
  const collections=[...new Set(props.copies.map(c=>c.collection||'').filter(Boolean))].sort();
  const visible=props.copies.filter(c=>(!collection||c.collection===collection)&&(c.name+' '+(c.collection||'')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selected=notOnPod.filter(c=>chosen.includes(c.id));
  async function collectionChange(copy:ReferenceCopy,value:string){if(blocked||running.current)return;running.current=true;setBusy(true);props.onBusy(true);try{await setReferenceCollection(copy.id,value);}catch(e){setError(storageMessage(e));}finally{running.current=false;setBusy(false);props.onBusy(false);}}
  function nameFor(copy: ReferenceCopy) { return names[copy.id] ?? current.find(character => copy.characterIds.includes(character.id))?.name ?? copy.name; }
  async function operate(action: 'cache' | 'restore', copies: ReferenceCopy[] = []) {
    if (blocked || running.current || !props.connected || !props.base) return;
    const base = props.base, controller = new AbortController(); abort.current = controller;
    running.current = true; setBusy(true); props.onBusy(true); setError(''); setNote('');
    let done = 0; const failures: string[] = [];
    const items = action === 'cache' ? missing : copies;
    let characters = [...props.characters];
    try {
      for (const item of items) {
        if (controller.signal.aborted || !alive.current || live.current.base !== base || live.current.locked || !live.current.connected) break;
        setNote((action === 'cache' ? 'Saving device copy ' : 'Uploading reference ') + (done + failures.length + 1) + ' / ' + items.length + '…');
        try {
          if (action === 'cache') await cacheUploadedReference(item as Character, controller.signal);
          else {
            const copy = await getReferenceCopy(item.id);
            if (!copy) throw Error('Device copy was removed. Choose its original photo or voice again.');
            const next = await restoreReferenceCopy(copy, base, characters, nameFor(copy), localId(), controller.signal);
            if (controller.signal.aborted || !alive.current || live.current.base !== base || live.current.locked || !live.current.connected) break;
            if (live.current.characters.some(c => c.base === base && c.id !== next.id && c.name.trim().normalize('NFKC').toLocaleLowerCase() === next.name.trim().normalize('NFKC').toLocaleLowerCase())) throw Error('This name was just added on another device. Rename this reference before retrying.');
            characters = [...characters.filter(c => c.id !== next.id), next];
            live.current.onSave(next);
          }
          done++;
        } catch (e) { if (controller.signal.aborted) break; failures.push(item.name + ': ' + storageMessage(e)); }
      }
      if (alive.current && live.current.base === base) {
        setNote(controller.signal.aborted ? 'Stopped. Completed device copies and uploads were kept.' : done + (action === 'cache' ? ' references saved on this device.' : ' references uploaded to this pod.'));
        setError(failures.join('\n'));
      }
    } finally { running.current = false; if (alive.current) setBusy(false); props.onBusy(false); }
  }
  async function remove(copies: ReferenceCopy[], all = false) {
    if (blocked || running.current || !copies.length) return;
    const ids = copies.map(copy => copy.id);
    if (!confirm((all ? 'Delete all ' + ids.length + ' device references?' : 'Delete “' + copies[0].name + '” from this device?') + '\n\nTheir saved photos and voices will be removed from this device. This cannot be undone. Uploaded references, other devices and pod files are kept.')) return;
    running.current = true; setBusy(true); props.onBusy(true); setError(''); setNote('');
    try {
      await deleteReferenceCopies(ids);
      if (alive.current) {
        setChosen(old => old.filter(id => !ids.includes(id)));
        setNames(old => Object.fromEntries(Object.entries(old).filter(([id]) => !ids.includes(id))));
        setNote(ids.length + (ids.length === 1 ? ' device reference deleted.' : ' device references deleted.') + ' Pod references were kept.');
      }
    }
    catch (e) { setError(storageMessage(e)); }
    finally { running.current = false; if (alive.current) setBusy(false); props.onBusy(false); }
  }
  return <details className="device-reference-copies" open={props.copies.length > 0 || undefined}>
    <summary><HardDrive size={16}/>On this device · {props.copies.length} references</summary>
    <p className="bulk-note">New photos and voices are saved here before upload. These copies work with the pod off. After moving pods, connect the new pod and upload them here to reuse their names.</p>
    <div className="reference-search"><input aria-label="Search device references" placeholder="Search references…" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filter reference collection" value={collection} onChange={e=>setCollection(e.target.value)}><option value="">All collections</option>{collections.map(c=><option key={c} value={c}>{c}</option>)}</select></div>
    <div className="character-form-actions">
      {missing.length > 0 && <button className="button secondary" disabled={blocked || !props.connected} onClick={() => void operate('cache')}><Download size={14}/>Save current references to device · {missing.length}</button>}
      {selected.length>0&&<button className="button secondary" disabled={blocked||!props.connected} onClick={()=>void operate('restore',selected)}>Upload selected · {selected.length}</button>}
      {notOnPod.length > 0 && <button className="button secondary" disabled={blocked || !props.connected} onClick={() => void operate('restore', notOnPod)}><Upload size={14}/>Upload all to this pod · {notOnPod.length}</button>}
      {props.copies.length > 0 && <ActionMenu label="Device reference actions"><button className="button danger" disabled={blocked} onClick={() => void remove(props.copies, true)}><Trash2 size={14}/>Delete all device references · {props.copies.length}</button></ActionMenu>}
    </div>
    {!props.copies.length && <p className="bulk-note">No device copies yet. Save a new reference, or copy existing files while their original pod is available.</p>}
    <div className="device-reference-list">{visible.map(copy => <article className="device-reference-card" key={copy.id}>
      <ReferenceMedia copy={copy}/>
      <label className="reference-copy-choice"><input type="checkbox" checked={chosen.includes(copy.id)} disabled={blocked} onChange={e=>setChosen(old=>e.target.checked?[...old,copy.id]:old.filter(id=>id!==copy.id))}/><strong>{copy.name}</strong></label><small>{copy.image ? 'Photo on device' : 'No photo'} · {copy.audio ? 'Voice on device' : 'No voice'}</small>
      <details><summary>Upload & manage</summary><div><label>Collection<input key={copy.collection||''} defaultValue={copy.collection||''} maxLength={60} placeholder="e.g. Film cast" disabled={blocked} onBlur={e=>{if(e.target.value.trim()!==(copy.collection||''))void collectionChange(copy,e.target.value);}}/></label>
      <label>Name on this pod<input value={nameFor(copy)} maxLength={60} disabled={blocked} onChange={e => setNames(old => ({...old, [copy.id]: e.target.value}))}/></label>
      <button className="button secondary" disabled={blocked || !props.connected} onClick={() => void operate('restore', [copy])}><Upload size={14}/>{current.some(c => copy.characterIds.includes(c.id)) ? 'Re-upload to this pod' : 'Upload to this pod'}</button>
      </div></details>
      <button className="text-button reference-copy-delete" disabled={blocked} aria-label={'Delete device reference ' + copy.name} onClick={() => void remove([copy])}><Trash2 size={14}/>Delete</button>
    </article>)}</div>
    {!!props.copies.length&&!visible.length&&<p className="bulk-note">No matching references.</p>}
    {note && <p className="bulk-note" role="status">{note}</p>}{(error || props.storageError) && <p className="error" role="alert">{error || props.storageError}</p>}
    <p className="bulk-note">Only on this device and app address; pairing shares reference records, not these files. Clearing website data or erasing this device’s app data removes its copies. Keep original files in Photos/Files too. Removing a character from a pod’s list keeps its device copy.</p>
  </details>;
}
