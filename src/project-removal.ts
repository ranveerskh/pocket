import type {Folder, Job} from './vault';

const ACTIVE = new Set(['staging','submitting','submission_unknown','queued','running','unknown','pausing','resuming']);
export function projectRemovalBusy(job: Job) { return ACTIVE.has(job.state) || !!job.cancelRequested; }
export function projectRemovalItems(jobs: Job[], ids: string[]) {
  const projects = new Set(ids);
  return jobs.filter(job => !job.hidden && !!job.folder && projects.has(job.folder));
}
/** Remove only confirmed folders/items; retain folders with failed or new scenes. */
export function finishProjectRemoval(jobs: Job[], folders: Folder[], ids: string[], deleted: string[], withMedia: boolean) {
  const projects = new Set(ids), done = new Set(deleted);
  const remaining = withMedia ? jobs.filter(job => !done.has(job.id) || job.hidden || !job.folder || !projects.has(job.folder)) : jobs;
  const retained = new Set(withMedia ? projectRemovalItems(remaining, ids).map(job => job.folder!) : []);
  const removed = new Set(ids.filter(id => !retained.has(id)));
  return {
    jobs: remaining.map(job => job.folder && removed.has(job.folder) ? {...job, folder: undefined} : job),
    folders: folders.filter(folder => !removed.has(folder.id)),
    removed: folders.filter(folder => removed.has(folder.id)).length,
  };
}
