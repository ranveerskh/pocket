import {localStorage} from './local-mode';
import {mediaKey} from './media-db';
import type {Job} from './vault';
export const SAVE_STATUS_EVENT='pocket-export-saved';
export function exportKey(job:Job){const file=job.files?.[0];return file?'pocket-exported:'+JSON.stringify([job.base,mediaKey(job,file)]):'';}
export function skipKey(job:Job){const file=job.files?.[0];return file?'pocket-skip-save:'+JSON.stringify([job.base,mediaKey(job,file)]):'';}
export function isSkipped(job:Job){try{return localStorage.getItem(skipKey(job))==='skipped';}catch{return false;}}
export function saveStatus(job:Job):'saved'|'skipped'|'pending'{try{if(localStorage.getItem(exportKey(job))==='saved')return 'saved';if(localStorage.getItem(skipKey(job))==='skipped')return 'skipped';}catch{}return 'pending';}
export function setSkipSaving(jobs:Job[],skip:boolean){for(const job of jobs){const key=skipKey(job);if(!key)continue;if(skip)localStorage.setItem(key,'skipped');else localStorage.removeItem(key);}window.dispatchEvent(new Event(SAVE_STATUS_EVENT));}
export function readyVideo(job:Job){return !job.hidden&&job.state==='complete'&&job.mode!=='image'&&!!job.files?.length&&!/\.(png|jpe?g|webp)$/i.test(job.files[0].filename||'');}
