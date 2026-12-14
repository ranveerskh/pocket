import type {Folder, Job} from './vault';

/** Remove only the confirmed project folders. Every scene and file is kept. */
export function removeProjectFolders(jobs: Job[], folders: Folder[], ids: string[]) {
  const removed = new Set(ids);
  return {
    jobs: jobs.map(job => job.folder && removed.has(job.folder) ? {...job, folder: undefined} : job),
    folders: folders.filter(folder => !removed.has(folder.id)),
    removed: folders.filter(folder => removed.has(folder.id)).length,
  };
}
