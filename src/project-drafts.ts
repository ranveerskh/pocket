export type ProjectDraft={prompt:string;bulkDraft:string;bulkFormat:string;mode:string;qwenTurbo:boolean;negativePrompt:string;guidance:number;enabledTemplates:string[];duration:number;aspect:string;quality:string;turbo:boolean;seed:string;characterIds:string[]};
const prefix='pocket-project-draft:';
function clean(value:unknown):ProjectDraft|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;const d=value as Record<string,unknown>;if(typeof d.prompt!=='string'||typeof d.bulkDraft!=='string')return null;
  const strings=(value:unknown)=>Array.isArray(value)?value.filter((id):id is string=>typeof id==='string').slice(0,1000):[];
  return {prompt:typeof d.prompt==='string'?d.prompt.slice(0,20000):'',bulkDraft:typeof d.bulkDraft==='string'?d.bulkDraft:'',bulkFormat:['auto','lines','blocks'].includes(String(d.bulkFormat))?String(d.bulkFormat):'auto',mode:['video','r2v','image','qwen'].includes(String(d.mode))?String(d.mode):'video',qwenTurbo:d.qwenTurbo===true,negativePrompt:typeof d.negativePrompt==='string'?d.negativePrompt.slice(0,10000):'',guidance:typeof d.guidance==='number'&&d.guidance>=1&&d.guidance<=10?d.guidance:1,enabledTemplates:strings(d.enabledTemplates),duration:[4,5,6,8,10].includes(Number(d.duration))?Number(d.duration):5,aspect:['landscape','portrait','square'].includes(String(d.aspect))?String(d.aspect):'landscape',quality:['draft','balanced','high'].includes(String(d.quality))?String(d.quality):'high',turbo:d.turbo===true,seed:typeof d.seed==='string'?d.seed.replace(/[^0-9]/g,'').slice(0,20):'',characterIds:strings(d.characterIds)};
}
export function readProjectDraft(storage:Storage,project:string){
  const raw=storage.getItem(prefix+(project||'unfiled'));if(!raw)return null;
  try {const value=clean(JSON.parse(raw));if(!value)throw Error();return value;}catch{throw Error('This project draft could not be read. Its saved copy was left unchanged.');}
}
export function saveProjectDraft(storage:Storage,project:string,draft:ProjectDraft){storage.setItem(prefix+(project||'unfiled'),JSON.stringify(draft));}
export function freshProjectDraft(previous:ProjectDraft):ProjectDraft{return {...previous,prompt:'',bulkDraft:'',seed:'',characterIds:[],enabledTemplates:[...previous.enabledTemplates]};}
