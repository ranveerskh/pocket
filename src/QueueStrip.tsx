import {useEffect, useMemo, useState} from 'react';
import {Clock3, ChevronRight, Play, FolderOpen, Download} from 'lucide-react';
import {queueRemaining, timeLabel} from './timing';
import {finishClock} from './mobile-model';
import {useTimingHistory} from './useTimingHistory';
import {WATCHED_EVENT, isWatched} from './watched-media';
import {galleryItems} from './gallery-model';
import {SAVE_STATUS_EVENT,readyVideo,saveStatus} from './save-status';
import type {Job} from './vault';
export default function QueueStrip({jobs, onOpen, onPreview, onProject, onSave}: {jobs: Job[]; onOpen: (job: Job) => void; onPreview:(job:Job)=>void; onProject:(job:Job)=>void; onSave:(job:Job)=>void}) {
  const samples = useTimingHistory(jobs), [now, setNow] = useState(Date.now), [watchRevision,setWatchRevision]=useState(0);
  const active = jobs.filter(j => !j.hidden && ['staging', 'submitting', 'submission_unknown', 'queued', 'running', 'unknown'].includes(j.state));
  const unwatched=useMemo(()=>galleryItems(jobs,'all').filter(j=>j.state==='complete'&&j.mode!=='image'&&j.files?.length&&!isWatched(j)),[jobs,watchRevision]);
  const unsaved=useMemo(()=>galleryItems(jobs,'all').filter(j=>readyVideo(j)&&saveStatus(j)==='pending'),[jobs,watchRevision]);
  const latest=jobs.filter(j=>!j.hidden).reduce<Job|undefined>((best,j)=>!best||j.created>best.created?j:best,undefined);
  useEffect(()=>{const changed=()=>setWatchRevision(n=>n+1);window.addEventListener(WATCHED_EVENT,changed);window.addEventListener(SAVE_STATUS_EVENT,changed);window.addEventListener('storage',changed);return()=>{window.removeEventListener(WATCHED_EVENT,changed);window.removeEventListener(SAVE_STATUS_EVENT,changed);window.removeEventListener('storage',changed);};},[]);
  useEffect(() => {
    if (!active.length) return;
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    refresh(); const timer = setInterval(refresh, 1000); document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [active.length]);
  if (!active.length&&!unwatched.length&&!jobs.some(readyVideo)) return null;
  const remaining = queueRemaining(jobs, samples, now), finish = finishClock(remaining.seconds, remaining.overdue, remaining.count, now);
  const target = active.find(j => j.state === 'running') || active[0];
  return <div className="global-queue-strip" aria-label="Generation and preview status">
    <button className="queue-strip-status" onClick={()=>target&&onOpen(target)} disabled={!target} aria-label="Open active generation queue" title="All projects; independent pods run in parallel. Paused shots excluded. Times are estimates."><Clock3 size={17}/><span><strong>{active.length ? active.length+' shots left'+(remaining.seconds===null?'':' · ≈ '+timeLabel(remaining.seconds)+(remaining.overdue?'+':'')) : 'Queue complete'}</strong><small>{active.length?(remaining.seconds===null?'Estimate unavailable':remaining.overdue?'Taking longer · updating estimate':finish?'Estimated finish · '+finish:'Waiting for timing'):'Ready for preview'}</small></span></button>
    <button className="queue-strip-preview" disabled={!unwatched.length} onClick={()=>onPreview(unwatched[0])} aria-label={unwatched.length+' ready shots to preview'}><Play size={15}/><span>{unwatched.length}<small>Preview</small></span></button>
    <button className="queue-strip-unsaved" disabled={!unsaved.length} onClick={()=>onSave(unsaved[0])} aria-label={unsaved.length+' videos to save'}><Download size={15}/><span>{unsaved.length}<small>To save</small></span></button>
    <button className="queue-strip-project" disabled={!latest} onClick={()=>latest&&onProject(latest)} aria-label="Open most recently created shot’s project"><FolderOpen size={17}/><span>Project</span><ChevronRight size={14}/></button>
  </div>;
}
