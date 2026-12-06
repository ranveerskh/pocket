import ReferenceBackup from './ReferenceBackup';
import ReferenceNameEditor from './ReferenceNameEditor';
import MultiReferenceUpload from './MultiReferenceUpload';
import {saveReferenceUpload} from './reference-import';
import {saveReferenceCopy,copyForCharacter,hasCompleteReferenceCopy,renameReferenceCopy} from './reference-copies';
import {useReferenceCopies} from './useReferenceCopies';
import {storageMessage} from './media-db';
import DeviceReferenceCopies from './DeviceReferenceCopies';
import ReferenceMedia from './ReferenceMedia';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Plus,Trash2,UserRound,LoaderCircle,ImagePlus,Copy} from 'lucide-react';
import {characterReferences,currentCharacterIds,selectCharactersForConnection,type Character} from './reference-model';
import {localId} from './gallery-model';
async function audioDuration(file:File):Promise<number>{return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),el=document.createElement('audio');const timer=setTimeout(()=>finish(new Error('Could not read this voice clip. Try WAV or MP3.')),15000);function finish(error?:Error){clearTimeout(timer);el.onloadedmetadata=null;el.onerror=null;el.removeAttribute('src');el.load();URL.revokeObjectURL(url);error?reject(error):resolve(el.duration);}el.preload='metadata';el.onloadedmetadata=()=>{const seconds=el.duration;if(!Number.isFinite(seconds)||seconds<2||seconds>15){finish(new Error('Choose a voice clip between 2 and 15 seconds.'));return;}clearTimeout(timer);el.onloadedmetadata=null;el.onerror=null;el.removeAttribute('src');el.load();URL.revokeObjectURL(url);resolve(seconds);};el.onerror=()=>finish(new Error('Could not read this voice clip. Try WAV or MP3.'));el.src=url;});}
export default function CharacterReferences({characters,selected,base,connected,disabled,locked,onSelected,onSave,onRemove,onRemoveAll,onBusy}:{characters:Character[];selected:string[];base:string;connected:boolean;disabled:boolean;locked:boolean;onSelected:(ids:string[])=>void;onSave:(c:Character)=>void;onRemove:(id:string)=>void;onRemoveAll:(ids:string[])=>void;onBusy:(busy:boolean)=>void}){
 const copies=useReferenceCopies();
 const [search,setSearch]=useState(''),[backupBusy,setBackupBusy]=useState(false);
 const reportBackupBusy=useCallback((value:boolean)=>{setBackupBusy(value);onBusy(value);},[onBusy]);
 const [copyBusy,setCopyBusy]=useState(false),[note,setNote]=useState('');
 const reportCopyBusy=useCallback((value:boolean)=>{setCopyBusy(value);onBusy(value);},[onBusy]);
 const [importBusy,setImportBusy]=useState(false);
 const reportImportBusy=useCallback((value:boolean)=>{setImportBusy(value);onBusy(value);},[onBusy]);
 const [importing,setImporting]=useState(false);
 const [expanded,setExpanded]=useState(true),[creating,setCreating]=useState(false),[name,setName]=useState(''),[image,setImage]=useState<File|null>(null),[audio,setAudio]=useState<File|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const alive=useRef(true),abort=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;abort.current?.abort();onBusy(false);};},[onBusy]);
 useEffect(()=>{if(locked){abort.current?.abort();setName('');setImage(null);setAudio(null);setCreating(false);setImporting(false);}},[locked]);
 useEffect(()=>{abort.current?.abort();setImporting(false);setCreating(false);setName('');setImage(null);setAudio(null);},[base]);
 const available=characters.filter(c=>c.base===base),activeIds=currentCharacterIds(characters,selected,base);let refs;try{refs=characterReferences(characters,activeIds,base);}catch{}
 const working=disabled||saving||importBusy||copyBusy||backupBusy||locked;
 function removeAll(){if(working||!available.length)return;if(!confirm('Remove all '+available.length+' saved references from this connection? Device copies and uploaded pod files are kept. References from other connections are kept.'))return;onRemoveAll(available.map(c=>c.id));setImporting(false);setCreating(false);setName('');setImage(null);setAudio(null);setError('');}
 function toggle(id:string){try{const ids=activeIds.includes(id)?activeIds.filter(x=>x!==id):[...activeIds,id];onSelected(selectCharactersForConnection(characters,selected,base,ids));setError('');}catch(e){setError((e as Error).message);}}
 function saveMetadata(c:Character){const copy=copyForCharacter(copies.copies,c);if(copy&&copy.name!==c.name)void renameReferenceCopy(c,copy).catch(e=>setError((e as Error).message));onSave(c);}
 async function pasteName(){try{const text=await navigator.clipboard.readText();if(alive.current)setName(text.trim().slice(0,60));}catch{setError('Clipboard unavailable. Paste into the name field manually.');}}
 async function save(){
  setError('');setNote('');
  if(connected&&characters.some(c=>c.base===base&&c.name.trim().normalize('NFKC').toLocaleLowerCase()===name.trim().normalize('NFKC').toLocaleLowerCase())){setError('Give each character version a unique name, such as Martha Young or Martha Present.');return;}
  if(!name.trim()||name.trim().length>60||/[\r\n|]/.test(name)||(!image&&!audio)){setError('Add a name of 1–60 characters without | or line breaks, and at least one photo or voice.');return;}
  setSaving(true);onBusy(true);const controller=new AbortController();abort.current=controller;
  try{
   const seconds=audio?await audioDuration(audio):undefined;
   if(!alive.current||controller.signal.aborted)return;
   let c:Character={id:localId(),name:name.trim(),base,audioSeconds:seconds};
   if(connected&&base){
    c=await saveReferenceUpload(c,{image,audio},controller.signal);
    if(!alive.current||controller.signal.aborted)return;
    saveMetadata(c);try{const ids=[...activeIds,c.id];onSelected(selectCharactersForConnection([...characters,c],selected,base,ids));}catch{}
    setNote('Reference uploaded. A device copy of its files is saved too.');
   }else{
    await saveReferenceCopy(c,{image,audio});
    if(!alive.current||controller.signal.aborted)return;
    setNote('Saved on this device. Connect a pod, then use Upload to this pod below.');
   }
   setName('');setImage(null);setAudio(null);setCreating(false);
  }catch(e){if(alive.current&&!controller.signal.aborted)setError(storageMessage(e));}
  finally{if(alive.current)setSaving(false);onBusy(false);}
 }
 return <section className="panel character-panel"><button className="character-heading" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}><UserRound size={18}/><span><strong>Character references · {available.length} on this pod</strong><small>{copies.copies.length} on this device · photos & voices</small></span><span>{expanded?'−':'+'}</span></button>{expanded&&<div className="character-content">
 {locked?<p className="bulk-note">Unlock your gallery to use saved characters.</p>:<><details className="character-help"><summary>How to use saved references</summary><p className="bulk-note">Save your full cast here, including separate past and present versions. Add CHARACTERS: Martha Young | Rose Young to each prompt to choose up to 3 for that shot. Checkboxes are the fallback when no CHARACTERS line is present. Save once on this device, then upload a copy to any connected pod. Voice clips: 2–15 seconds each, at most 15 seconds combined. Photos and voices are optional individually.</p></details>
 {available.length>0&&<div className="character-remove-all"><span>Current connection · {available.length} references</span><button className="button danger" disabled={working} onClick={removeAll}><Trash2 size={14}/>Remove all references</button></div>}
 <label className="reference-search-pod">Search current pod<input value={search} placeholder="Reference name…" onChange={e=>setSearch(e.target.value)}/></label><div className="character-list">{available.filter(c=>c.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(c=><article className={'character-card '+(activeIds.includes(c.id)?'character-selected':'')} key={c.id}><label className="character-select"><input type="checkbox" checked={activeIds.includes(c.id)} disabled={working} onChange={()=>toggle(c.id)}/><strong>{c.name}</strong></label><ReferenceNameEditor character={c} characters={characters} disabled={working} onSave={saveMetadata}/><ReferenceMedia character={c} copy={copyForCharacter(copies.copies,c)}/><div className="character-assets"><span>{c.image?'Photo saved':'No photo'}</span><span>{c.audio?'Voice · '+c.audioSeconds?.toFixed(1)+'s':'No voice'}</span><span>{hasCompleteReferenceCopy(copyForCharacter(copies.copies,c),c)?'Device copy saved':'Not saved on this device'}</span></div><button className="text-button" disabled={working} onClick={()=>{if(confirm('Remove this saved character? Uploaded files stay on RunPod.'))onRemove(c.id);}}><Trash2 size={13}/>Remove saved character</button></article>)}</div>
 {!available.length&&<p className="character-empty">No saved characters on this connection yet.</p>}
 {characters.some(c=>c.base!==base)&&<p className="bulk-note">References on other pods are kept separately. Restore their device copies below, or reconnect the original pod to save copies while its files are still available.</p>}
 <div className="reference-tags" aria-label="Selected reference tags">{refs?.images.map((r,i)=><span key={'i'+i}>{'<Picture '+(i+1)+'>'} · {r.name}</span>)}{refs?.audios.map((r,i)=><span key={'a'+i}>{'<Audio '+(i+1)+'>'} · {r.name}</span>)}</div>
 {activeIds.length>0&&<p className="bulk-note">These manual assignments apply when a prompt has no CHARACTERS line. Keep speaker dialogue in your scene prompt. Voice samples guide timbre, not the words spoken. Identity and voice matching can vary.</p>}
 <ReferenceBackup copies={copies.copies} disabled={disabled||saving||copyBusy||importBusy||locked} onBusy={reportBackupBusy}/>
 <DeviceReferenceCopies copies={copies.copies} storageError={copies.error} characters={characters} base={base} connected={connected} disabled={disabled||saving||importBusy||backupBusy} locked={locked} onSave={saveMetadata} onBusy={reportCopyBusy}/>
 {importing?<MultiReferenceUpload base={base} connected={connected} locked={locked} disabled={disabled||saving||copyBusy||backupBusy} characters={characters} onSave={saveMetadata} onBusy={reportImportBusy} onClose={()=>setImporting(false)}/>:!creating?<div className="character-form-actions"><button className="button secondary" disabled={working} onClick={()=>setCreating(true)}><Plus size={15}/>New character</button><button className="button secondary" disabled={working} onClick={()=>{setError('');setImporting(true);}}><ImagePlus size={15}/>Add multiple photos</button></div>:<div className="character-form"><label>Character name<div className="reference-import-name"><input value={name} maxLength={60} disabled={working} onChange={e=>setName(e.target.value)} placeholder="e.g. Martha Young"/><button className="text-button" disabled={working} onClick={()=>void pasteName()}><Copy size={13}/>Paste</button></div></label><label>Photo · optional<input type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={e=>setImage(e.target.files?.[0]||null)}/></label><label>Voice · optional<input type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,audio/webm,.wav,.mp3,.m4a,.flac" disabled={working} onChange={e=>setAudio(e.target.files?.[0]||null)}/></label><div className="character-form-actions"><button className="button secondary" disabled={working} onClick={save}>{saving?<LoaderCircle size={16} className="spin"/>:<Plus size={16}/>}{connected?'Save character':'Save on device'}</button><button className="text-button" disabled={working} onClick={()=>setCreating(false)}>Cancel</button></div>{!connected&&<p className="bulk-note">You can save photos and voices on this device now, then upload them after connecting a pod.</p>}</div>}
 <p className="bulk-note">New references keep a device copy as well as the uploaded pod file. Older references need Save current references to device while the original files are available. Removing a saved character keeps its device copy for reuse.</p>{note&&<p className="bulk-note" role="status">{note}</p>}</>}{error&&<p className="error" role="alert">{error}</p>}
 </div>}</section>;
}
