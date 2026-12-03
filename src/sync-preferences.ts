import {localStorage} from './local-mode.ts';
export type SharedPreferences=Partial<Record<'connection'|'ai'|'pods'|'podTarget', {value:string;at:number}>>;
const KEY='pocket-shared-preferences-v1';
export function cleanPreferences(raw:any):SharedPreferences{
 const result:SharedPreferences={};
 for(const name of ['connection','ai','pods','podTarget'] as const){const entry=raw?.[name];if(!entry||!Number.isFinite(entry.at)||entry.at<=0||entry.at>Date.now()+300000)continue;
 const valid=name==='podTarget'?!!parsePodTarget(entry.value):name!=='connection'?/^[a-f0-9]{64}$/.test(entry.value):/^https:\/\/[a-z0-9-]+\.proxy\.runpod\.net$/.test(entry.value);
 if(valid)result[name]={value:entry.value,at:entry.at};}return result;
}
export function readPreferences():SharedPreferences{try{return cleanPreferences(JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{return {};}}
export function mergePreferences(a:SharedPreferences,b:SharedPreferences):SharedPreferences{const result={...a};for(const name of ['connection','ai','pods','podTarget'] as const){if(b[name]&&(!result[name]||b[name]!.at>result[name]!.at))result[name]=b[name];}return result;}
export function applyPreferences(value:SharedPreferences){const next=mergePreferences(readPreferences(),cleanPreferences(value));localStorage.setItem(KEY,JSON.stringify(next));if(next.ai)localStorage.setItem('pocket-ai-token',next.ai.value);if(next.pods)localStorage.setItem('pocket-pod-token',next.pods.value);const target=parsePodTarget(next.podTarget?.value);if(target&&target.access===localStorage.getItem('pocket-pod-token')){localStorage.setItem('pocket-selected-pod',target.id);localStorage.setItem('pocket-pod-port',String(target.port));}window.dispatchEvent(new Event('pocket-preferences-applied'));return next;}
export function sharePreference(name:'connection'|'ai'|'pods'|'podTarget',value:string){const previous=readPreferences();if(previous[name]?.value===value)return;applyPreferences({[name]:{value,at:Math.max(Date.now(),(previous[name]?.at||0)+1)}});window.dispatchEvent(new Event('pocket-preferences-changed'));}

// A target belongs to one saved credential; stale selections from another account cannot win.
export function parsePodTarget(value:unknown):{access:string;id:string;port:number}|null{try{if(typeof value!=='string'||value.length>300)return null;const t=JSON.parse(value);return /^[a-f0-9]{64}$/.test(t.access)&&typeof t.id==='string'&&/^[a-z0-9-]{1,100}$/.test(t.id)&&Number.isInteger(t.port)&&t.port>0&&t.port<65536?{access:t.access,id:t.id,port:t.port}:null;}catch{return null;}}

export function preferredRunPodBase(prefs=readPreferences()){const target=parsePodTarget(prefs.podTarget?.value);return target&&target.access===prefs.pods?.value&&(!prefs.connection||prefs.podTarget!.at>=prefs.connection.at)?`https://${target.id}-${target.port}.proxy.runpod.net`:prefs.connection?.value;}
