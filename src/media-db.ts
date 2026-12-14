import {deviceResetting} from './reset-state.ts';
import {mediaURL as resolveMediaURL, isLocal} from './local-mode.ts';
import type {Job,MediaFile} from './vault';
export type StoredMedia={id:string;owner:string;hidden:boolean;size:number;mime:string;blob?:Blob;cipher?:ArrayBuffer;iv?:Uint8Array};
export const mediaKey=(job:Job,file:MediaFile)=>JSON.stringify([job.id,file.filename,file.subfolder||'',file.type||'output']);
export const remoteMediaURL=(base:string,file:MediaFile,download=false)=>resolveMediaURL(base,file,download);
let connection:Promise<IDBDatabase>|undefined;
export function database(){if(deviceResetting)return Promise.reject(new Error('Device reset in progress.'));if(!connection)connection=new Promise<IDBDatabase>((resolve,reject)=>{if(typeof indexedDB==='undefined'){reject(new Error('Device storage is unavailable in this browser.'));return;}const r=indexedDB.open(isLocal?'pocket-local-device-media':'pocket-device-media',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('media')){const s=r.result.createObjectStore('media',{keyPath:'id'});s.createIndex('owner','owner');}if(!r.result.objectStoreNames.contains('reference-copies'))r.result.createObjectStore('reference-copies',{keyPath:'id'});if(!r.result.objectStoreNames.contains('posters')){const store=r.result.createObjectStore('posters',{keyPath:'id'});store.createIndex('owner','owner');}};r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();connection=undefined;};resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Close other Pocket Studio tabs, then retry device storage.'));}).catch(e=>{connection=undefined;throw e;});return connection;}
async function query<T>(run:(store:IDBObjectStore)=>IDBRequest<T>){const db=await database();return new Promise<T>((resolve,reject)=>{const tx=db.transaction('media','readonly'),r=run(tx.objectStore('media'));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export const getStored=(id:string)=>query<StoredMedia|undefined>(s=>s.get(id));
export const storedForJob=(id:string)=>query<StoredMedia[]>(s=>s.index('owner').getAll(id));
export const storedKeys=()=>query<IDBValidKey[]>(s=>s.getAllKeys());
export async function writeStored(rows:StoredMedia[]){if(deviceResetting)throw new Error('Device reset in progress.');const db=await database();await new Promise<void>((resolve,reject)=>{const tx=db.transaction('media','readwrite');for(const row of rows)tx.objectStore('media').put(row);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||new Error('Device storage write failed.'));tx.onerror=()=>{};});}
export async function deleteStoredJobs(owners:string[]){
 const db=await database();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(['media','posters'],'readwrite');
 for(const name of ['media','posters']){const store=tx.objectStore(name);for(const owner of new Set(owners)){const request=store.index('owner').openCursor(IDBKeyRange.only(owner));request.onsuccess=()=>{const cursor=request.result;if(cursor){cursor.delete();cursor.continue();}};}}
 tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Device deletion failed.'));tx.onerror=()=>{};});
}
export type StoredPoster=StoredMedia&{source:string};
export async function getStoredPoster(id:string):Promise<StoredPoster|undefined>{const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('posters'),r=tx.objectStore('posters').get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function writeStoredPoster(row:StoredPoster){const db=await database();if(deviceResetting)throw Error('Device reset in progress.');await new Promise<void>((resolve,reject)=>{const tx=db.transaction('posters','readwrite');tx.objectStore('posters').put(row);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Thumbnail cache unavailable.'));tx.onerror=()=>{};});}
export async function deleteStoredPosters(owner:string){const db=await database();await new Promise<void>((resolve,reject)=>{const tx=db.transaction('posters','readwrite'),r=tx.objectStore('posters').index('owner').openCursor(IDBKeyRange.only(owner));r.onsuccess=()=>{const c=r.result;if(c){c.delete();c.continue();}};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});}
export const posterSource=(job:Job,file:MediaFile)=>JSON.stringify(['poster-v1',job.base,mediaKey(job,file),!!job.hidden,!!file.podDeleted]);

export async function encodeMedia(id:string,owner:string,blob:Blob,hidden:boolean,key:CryptoKey|null):Promise<StoredMedia>{if(!blob.size)throw new Error('Empty media cannot be saved.');if(!hidden)return{id,owner,hidden:false,size:blob.size,mime:blob.type,blob};if(!key)throw new Error('Unlock Hidden before saving this item.');const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await blob.arrayBuffer());return{id,owner,hidden:true,size:blob.size,mime:blob.type,cipher,iv};}
export async function decodeMedia(row:StoredMedia,key:CryptoKey|null):Promise<Blob>{if(!row.hidden&&row.blob)return row.blob;if(!key||!row.cipher||!row.iv)throw new Error('Unlock Hidden to access this file.');const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv as BufferSource},key,row.cipher);return new Blob([data],{type:row.mime});}
const lanes=new Map<string,Promise<unknown>>();
export function mediaTask<T>(owner:string,task:()=>Promise<T>):Promise<T>{const next=(lanes.get(owner)||Promise.resolve()).catch(()=>{}).then(task);lanes.set(owner,next);void next.finally(()=>{if(lanes.get(owner)===next)lanes.delete(owner);}).catch(()=>{});return next;}
export const storageMessage=(e:unknown)=>(e as DOMException)?.name==='QuotaExceededError'?'Phone storage is full. Export important projects and free space, then retry.':e instanceof Error?e.message:'Could not save to this device.';

export async function closeMediaDatabase(){if(connection){try{(await connection).close();}finally{connection=undefined;}}}
