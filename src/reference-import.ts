import type {Character} from './reference-model.ts';
import {saveReferenceCopy, linkReferenceCopy, type ReferenceCopy, type ReferenceFiles} from './reference-copies.ts';
export const MAX_REFERENCE_PHOTOS=20;
export type PhotoDraft={id:string;name:string;file:File;state:'ready'|'uploading'|'saved'|'error';error?:string};
export function photoName(filename:string){return filename.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60);}
const normalized=(name:string)=>name.trim().normalize('NFKC').toLocaleLowerCase();
export function photoErrors(rows:PhotoDraft[],existingNames:string[]){
 const names=new Set(existingNames.map(normalized)),errors=new Map<string,string>();
 const counts=new Map<string,number>();for(const row of rows.filter(r=>r.state!=='saved')){const key=normalized(row.name);counts.set(key,(counts.get(key)||0)+1);}
 for(const row of rows){if(row.state==='saved')continue;const name=row.name.trim(),key=normalized(name);
  if(!/\.(png|jpe?g|webp)$/i.test(row.file.name)||row.file.type&&!['image/png','image/jpeg','image/webp'].includes(row.file.type))errors.set(row.id,'Choose a JPG, PNG or WebP photo.');
  else if(row.file.size>15*1024*1024)errors.set(row.id,'Photo must be under 15 MB.');
  else if(!row.file.size)errors.set(row.id,'This photo is empty. Choose another file.');
  else if(!name||name.length>60||/[\r\n|]/.test(name))errors.set(row.id,'Use a name of 1–60 characters, without | or line breaks.');
  else if(names.has(key)||(counts.get(key)||0)>1)errors.set(row.id,'Use a unique name, e.g. Martha Young or Martha Present.');
 }
 return errors;
}
export async function uploadReference(base:string,file:File,kind:'image'|'audio',signal?:AbortSignal){
 if(file.size>15*1024*1024)throw Error('Each reference file must be under 15 MB.');
 const form=new FormData();form.set('base',base);form.set('kind',kind);form.set(kind,file);
 const res=await fetch('/api/comfy',{method:'POST',body:form,signal});const data=await res.json();
 if(!res.ok||data.error)throw Error(data.error||'Reference upload failed.');
 if(typeof data.name!=='string'||!data.name)throw Error('Upload returned no file name. Retry this photo.');
 return(data.subfolder?data.subfolder+'/':'')+data.name;
}
// The device write must succeed before the first pod upload. A failed network
// request or later pod migration must not take the only copy with it.
export async function saveReferenceUpload(character:Character,files:ReferenceFiles,signal?:AbortSignal){
 await saveReferenceCopy(character,files);
 signal?.throwIfAborted();
 const next={...character};
 if(files.image)next.image=await uploadReference(character.base,files.image,'image',signal);
 signal?.throwIfAborted();
 if(files.audio)next.audio=await uploadReference(character.base,files.audio,'audio',signal);
 signal?.throwIfAborted();
 return next;
}
export async function restoreReferenceCopy(copy:ReferenceCopy,base:string,characters:Character[],name:string,id:string,signal?:AbortSignal){
 if(!base)throw Error('Connect your RunPod before uploading a device copy.');
 const previous=characters.find(c=>c.base===base&&copy.characterIds.includes(c.id));
 const label=name.trim();
 if(!label||label.length>60||/[\r\n|]/.test(label))throw Error('Use a reference name of 1–60 characters without | or line breaks.');
 if(characters.some(c=>c.base===base&&c.id!==previous?.id&&normalized(c.name)===normalized(label)))throw Error('This name already exists on the current pod. Change the name above before uploading.');
 if(!copy.image&&!copy.audio)throw Error('This device copy has no photo or voice. Choose the original file again.');
 if(copy.audio&&(!copy.audioSeconds||copy.audioSeconds<2||copy.audioSeconds>15))throw Error('This saved voice has an invalid duration. Choose its original voice file again.');
 const next:Character={id:previous?.id||id,name:label,base};
 signal?.throwIfAborted();
 if(copy.image)next.image=await uploadReference(base,new File([copy.image],copy.imageName||'reference.png',{type:copy.image.type}),'image',signal);
 signal?.throwIfAborted();
 if(copy.audio){next.audio=await uploadReference(base,new File([copy.audio],copy.audioName||'reference.wav',{type:copy.audio.type}),'audio',signal);next.audioSeconds=copy.audioSeconds;}
 signal?.throwIfAborted();
 await linkReferenceCopy(copy.id,next.id);
 signal?.throwIfAborted();
 return next;
}
