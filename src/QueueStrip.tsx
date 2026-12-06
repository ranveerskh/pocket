import {useEffect, useState} from 'react';
import {Clock3, ChevronRight} from 'lucide-react';
import {queueRemaining, timeLabel} from './timing';
import {finishClock} from './mobile-model';
import {useTimingHistory} from './useTimingHistory';
import type {Job} from './vault';
export default function QueueStrip({jobs, onOpen}: {jobs: Job[]; onOpen: (job: Job) => void}) {
  const samples = useTimingHistory(jobs), [now, setNow] = useState(Date.now);
  const active = jobs.filter(j => !j.hidden && ['staging', 'submitting', 'submission_unknown', 'queued', 'running', 'unknown'].includes(j.state));
  useEffect(() => {
    if (!active.length) return;
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    refresh(); const timer = setInterval(refresh, 1000); document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [active.length]);
  if (!active.length) return null;
  const remaining = queueRemaining(jobs, samples, now), finish = finishClock(remaining.seconds, remaining.overdue, remaining.count, now);
  const target = active.find(j => j.state === 'running') || active[0];
  return <button className="global-queue-strip" onClick={() => onOpen(target)} aria-label="Open active generation queue" title="All projects; independent pods run in parallel. Paused shots excluded. Times are estimates."><Clock3 size={17}/><span><strong>{active.length} shots left · {remaining.seconds === null ? 'Estimate unavailable' : '≈ ' + timeLabel(remaining.seconds) + (remaining.overdue ? '+' : '')}</strong><small>{remaining.overdue ? 'Taking longer · updating estimate' : finish ? 'Estimated finish · ' + finish : 'Waiting for timing history or queue status'}</small></span><ChevronRight size={17}/></button>;
}
