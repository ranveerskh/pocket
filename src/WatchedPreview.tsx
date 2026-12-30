import {useEffect,useState} from 'react';
import {Play} from 'lucide-react';
import {WATCHED_EVENT,isWatched,watchedKey} from './watched-media';
import MediaPoster from './MediaPoster';
import type {Job} from './vault';
export default function WatchedPreview({job}:{job:Job}){
 const key=watchedKey(job),[revision,setRevision]=useState(0), watched=isWatched(job); void revision;
 useEffect(()=>{const changed=()=>setRevision(n=>n+1);window.addEventListener(WATCHED_EVENT,changed);window.addEventListener('storage',changed);return()=>{window.removeEventListener(WATCHED_EVENT,changed);window.removeEventListener('storage',changed);};},[key]);
 return <><MediaPoster job={job}/>{!watched&&<span className="shot-preview-label"><Play size={16}/> Preview</span>}</>;
}
