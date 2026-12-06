import type {Folder} from './vault';
export type ProjectOrder = 'recent' | 'oldest' | 'az' | 'za';
export type RecentProjects = Record<string, number>;
export function readRecentProjects(raw: string | null): RecentProjects {
  try { return Object.fromEntries(Object.entries(JSON.parse(raw || '{}')).filter(([id, at]) => id.length <= 180 && typeof at === 'number' && Number.isFinite(at) && at > 0).slice(-100)) as RecentProjects; }
  catch { return {}; }
}
export function recentProjects(folders: Folder[], recent: RecentProjects, order:ProjectOrder='recent') {
  return [...folders].sort((a,b)=>{
    const name=a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
    if(order==='az'||order==='za')return order==='za'?-name:name;
    return (order==='oldest'?1:-1)*((recent[a.id]||0)-(recent[b.id]||0))||name;
  });
}
export function finishClock(seconds: number | null, overdue: boolean, count: number, now: number, locale?: string) {
  if (!count || seconds === null || overdue || !Number.isFinite(seconds)) return null;
  const finish = new Date(now + Math.max(0, seconds) * 1000), today = new Date(now);
  const days = (Date.UTC(finish.getFullYear(), finish.getMonth(), finish.getDate()) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000;
  const time = finish.toLocaleTimeString(locale, {hour: 'numeric', minute: '2-digit'});
  return (days === 1 ? 'Tomorrow ' : days > 1 ? finish.toLocaleDateString(locale, {weekday: 'short', month: 'short', day: 'numeric'}) + ' ' : '') + time;
}
