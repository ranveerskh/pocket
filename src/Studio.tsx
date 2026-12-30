import {readProjectDraft,saveProjectDraft,freshProjectDraft,type ProjectDraft} from './project-drafts';
import ProjectPicker from './ProjectPicker';
import QueueStrip from './QueueStrip';
import ReferenceSelector from './ReferenceSelector';
import SettingsGroup from './SettingsGroup';
import {readRecentProjects,type ProjectOrder} from './mobile-model';
import {usePhoneKeyboard} from './usePhoneKeyboard';
import RenderQuality from './RenderQuality';
import {useComposerMode} from './useComposerMode';
import PodControls,{usePodControls} from './PodControls';
import RunPodStatus,{autoStopQueueBusy} from './RunPodStatus';
import {useQueuePause,executionId} from './useQueuePause';
import {sharePreference,readPreferences,preferredRunPodBase} from './sync-preferences';
import {AISettings,ImprovePrompt,usePromptAssistant} from './PromptAssistant';
import {mediaURL as resolveMediaURL, isLocal} from './local-mode';
import {localStorage} from './local-mode';
import {memo,useCallback,useEffect,useLayoutEffect,useState,useRef} from 'react';
import {useGalleryStore,type Job} from './vault';
import Gallery from './Gallery';
import ProjectWorkspace from './ProjectWorkspace';
import DeviceStorage from './DeviceStorage';
import CleanupGuide from './CleanupGuide';
import EraseDeviceSettings from './EraseDeviceSettings';
import DeviceSync, {useDeviceSync} from './DeviceSync';
import ThemeSettings, {useTheme} from './ThemeSettings';
import FolderExportSettings, {useFolderExport} from './FolderExportSettings';
import LocalMedia,{DeviceBadge,DeviceLibraryProvider,useDeviceLibrary} from './LocalMedia';
import Timing from './Timing';
import {mergeJobStatus,jobTiming,timeLabel} from './timing';
import {creationLabel} from './gallery-model';
import PasteButton from './PasteButton';
import DownloadButton from './DownloadButton';
import BulkPanel,{type BulkState} from './BulkPanel';
import PrivateAccess from './PrivateAccess';
import CompletionAlerts from './CompletionAlerts';
import CharacterReferences from './CharacterReferences';
import {characterReferences,currentCharacterIds,referencePrompt,type Character} from './reference-model';
import {chunks, type BulkFormat} from './bulk-model';
import {applyBatchCancellation, canCancelBulk, type BatchCancellation} from './bulk-cancel';
import {planShot, planShots} from './shot-plan';
import ShotPreview from './ShotPreview';
import {localId} from './gallery-model';
import Templates,{applyTemplates} from './Templates';
import {Clapperboard,MonitorPlay,Plus,ArrowUpRight,Settings2,UserRound,Film,Link2,ImagePlus,X,Sparkles,Check,LoaderCircle,AlertCircle,RotateCcw,ChevronRight,Wifi,Zap} from 'lucide-react';

const MemoReferences=memo(CharacterReferences);

type VideoFile={filename:string;subfolder:string;type:string};

const samples=['A quiet cinematic moment','A character speaks','Product in motion'];
const samplePrompts=["One continuous cinematic shot inside a warm café on a rainy night. An adult woman in a navy coat looks up from her coffee and gives a subtle, hopeful smile to someone off camera. Locked camera, natural expressions, realistic skin and soft window reflections. Audio: quiet café ambience, gentle rain. No music, text or subtitles.","One continuous medium close-up of an adult man seated inside a parked bus at night. He looks toward the front-right entrance with quiet concern, remaining seated throughout. At 0.1 seconds he says softly: ‘I thought you weren't coming back.’ His expression stays serious. Audio: low engine hum and rain outside. No other speakers, no music, no text or subtitles.","A cinematic studio shot of a matte black perfume bottle on a wet stone pedestal. A slow, controlled camera orbit reveals soft reflections, with a narrow beam of warm light behind the bottle. Preserve the bottle's shape throughout. Audio: subtle water droplets. No text, labels or music."];
const newSeed=()=>Math.floor(Math.random()*1000000000000000);
function size(quality:string,aspect:string){const s=quality==='high'?[1344,768]:quality==='balanced'?[1152,640]:[832,480];return aspect==='square'?[quality==='high'?1024:quality==='balanced'?864:640,quality==='high'?1024:quality==='balanced'?864:640]:aspect==='portrait'?[...s].reverse():s;}
function media(base:string,f:VideoFile,download=false){return resolveMediaURL(base,f,download);}
async function api(base:string,action:string,params:any={}) {const r=await fetch('/api/comfy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({base,action,...params})});const d:any=await r.json();if(!r.ok||d.error)throw new Error(d.error||'Could not reach RunPod.');return d;}
export default function Studio(){
 const aiAssistant=usePromptAssistant();
 const keyboardOpen=usePhoneKeyboard();
 const [navigationKey,setNavigationKey]=useState(0);
 const [referencesVisited,setReferencesVisited]=useState(false);
 const blockedDrafts=useRef(new Set<string>());
 const [draftSave,setDraftSave]=useState<'idle'|'saving'|'saved'|'error'>('idle');
 const [projectOrder,setProjectOrder]=useState<ProjectOrder>(()=>{try{const value=localStorage.getItem('pocket-project-order');return value&&['recent','oldest','az','za'].includes(value)?value as ProjectOrder:'recent';}catch{return 'recent';}});
 function changeProjectOrder(order:ProjectOrder){setProjectOrder(order);try{localStorage.setItem('pocket-project-order',order);}catch{setMessage('This browser could not remember the project order.');}}
 const [recent,setRecent]=useState(()=>{try{return readRecentProjects(localStorage.getItem('pocket-recent-projects'));}catch{return {};}});
 const pageRef=useRef<HTMLElement>(null);
 const [refBusy,setRefBusy]=useState(false);const[galleryBusy,setGalleryBusy]=useState(false);
 const [privatePrompt,setPrivatePrompt]=useState(false),[privateOpen,setPrivateOpen]=useState(false);
 const [bulkState,setBulkState]=useState<BulkState>({adding:false,added:0,total:0,error:'',finished:false});const stopBulk=useRef(false);const [recovering,setRecovering]=useState(false);
 const vault=useGalleryStore();const localMedia=useDeviceLibrary(vault);const {jobs,setJobs}=vault;
 const folderExport=useFolderExport(vault,localMedia);
 const saveCharacter=useCallback((c:Character)=>vault.setCharacters(prev=>prev.some(item=>item.id===c.id)?prev.map(item=>item.id===c.id?c:item):[...prev,c]),[vault.setCharacters]);
 const removeCharacters=useCallback((ids:string[])=>{const removing=new Set(ids);vault.setCharacters(prev=>prev.filter(c=>!removing.has(c.id)));vault.setCharacterIds(prev=>prev.filter(id=>!removing.has(id)));},[vault.setCharacters,vault.setCharacterIds]);
 const removeCharacter=useCallback((id:string)=>{vault.setCharacters(prev=>prev.filter(c=>c.id!==id));vault.setCharacterIds(prev=>prev.filter(x=>x!==id));},[vault.setCharacters,vault.setCharacterIds]);

 const theme=useTheme();
 const [mediaProject,setMediaProject]=useState('');
 const [focusJobKey,setFocusJobKey]=useState('');
 const [composeRequest,setComposeRequest]=useState(0);
 const [projectColumns,setProjectColumns]=useState(()=>{
  try{
   const saved=JSON.parse(localStorage.getItem('pocket-project-columns')||'{}');
   return {
    phone:[1,2,3].includes(saved.phone)?Number(saved.phone):2,
    laptop:[2,3,4].includes(saved.laptop)?Number(saved.laptop):0,
   };
  }catch{return {phone:2,laptop:0};}
 });
 function changeProjectColumns(screen:'phone'|'laptop',value:number){
  const next={...projectColumns,[screen]:value};
  setProjectColumns(next);
  try{localStorage.setItem('pocket-project-columns',JSON.stringify(next));}
  catch{setMessage('This browser could not remember the grid setting.');}
 }
 const composerMode=useComposerMode();
 const [singleOverride,setSingleOverride]=useState(false);
 const [bulkDraft,setBulkDraft]=useState(()=>{try{const t=JSON.parse(localStorage.getItem('pocket-compose-draft')||'{}').text;return typeof t==='string'?t:'';}catch{return '';}});
 const [bulkFormat,setBulkFormat]=useState<BulkFormat>(()=>{try{const f=JSON.parse(localStorage.getItem('pocket-compose-draft')||'{}').format;return ['auto','lines','blocks'].includes(f)?f:'auto';}catch{return 'auto';}});
 const [cancelling,setCancelling]=useState<string[]>([]);
 const [bulkCancelBusy,setBulkCancelBusy]=useState(false),[bulkCancelMessage,setBulkCancelMessage]=useState('');
 const cancelInFlight=useRef(false),bulkRequest=useRef<Promise<any>|null>(null);

 const [enabledTemplates,setEnabledTemplates]=useState<string[]>([]);const [saveFolder,setSaveFolder]=useState('');
 const [qwenTurbo,setQwenTurbo]=useState(false);
 const [mode,setMode]=useState(isLocal?'image':'video');const isQwen=mode==='qwen',isImage=mode==='image'||isQwen,isR2V=mode==='r2v';const qwenTurboEnabled=isLocal&&isQwen&&qwenTurbo;const modelName=isQwen?(qwenTurboEnabled?'Qwen Image 2.1 Turbo':'Qwen Image 2.1'):isImage?'Z-Image Turbo':isR2V?'MiniMax H3 R2V':'MiniMax H3 T2V';const workflowId=isR2V?'builtin-r2v':isQwen?(qwenTurboEnabled?'builtin-qwen-image21-turbo':'builtin-qwen-image21'):undefined;const supportsReference=mode==='video';
 const [tab,setTab]=useState('library');const [base,setBase]=useState(isLocal?'http://127.0.0.1:8000':'');const [draftBase,setDraftBase]=useState(isLocal?'http://127.0.0.1:8000':'');const [connected,setConnected]=useState(false);const [checking,setChecking]=useState(false);const [device,setDevice]=useState('');const [turboReady,setTurboReady]=useState(false);
 const [negativePrompt,setNegativePrompt]=useState(''),[guidance,setGuidance]=useState(1);const [prompt,setPrompt]=useState('');const [duration,setDuration]=useState(5);const [aspect,setAspect]=useState('landscape');const [quality,setQuality]=useState(isLocal?'draft':'high');const [turbo,setTurbo]=useState(false);const [seed,setSeed]=useState('');const [file,setFile]=useState<File|null>(null);const [preview,setPreview]=useState('');
 const queuePause=useQueuePause(vault);
 const [podPanel,setPodPanel]=useState(false),[connectionEnabled,setConnectionEnabled]=useState(()=>localStorage.getItem('pocket-connection-enabled')!=='off');
 const podPower=usePodControls({base,connected,onTarget:address=>{connectionAttempt.current++;setBase(address);setDraftBase(address);setConnected(false);setChecking(false);},enabled:connectionEnabled,visible:tab==='settings'||podPanel,onReady:address=>{void connectModel(address,mode);},onStopped:address=>{if(base===address){connectionAttempt.current++;setConnected(false);setChecking(false);}}});
 const deviceSync=useDeviceSync(vault,{base,onVisibility:localMedia.setHidden,onConnection:address=>{setBase(address);setDraftBase(address);if(connectionEnabled)void connectModel(address,mode);}});
 const [current,setCurrent]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [jobMessage,setJobMessage]=useState('');const [ready,setReady]=useState(false);const [advanced,setAdvanced]=useState(false);const fileInput=useRef<HTMLInputElement>(null);
 const job=jobs.find(j=>j.id===current&&!j.hidden); const active=job&&['queued','running','unknown'].includes(job.state);const dims=size(quality,aspect);
 useEffect(()=>{try{const p=JSON.parse(localStorage.getItem('pocket-settings')||'{}');if(['video','r2v','image','qwen'].includes(p.mode))setMode(p.mode);if(isLocal&&typeof p.qwenTurbo==='boolean')setQwenTurbo(p.qwenTurbo);if(typeof p.negativePrompt==='string')setNegativePrompt(p.negativePrompt);if(typeof p.guidance==='number'&&p.guidance>=1&&p.guidance<=10)setGuidance(p.guidance);if(p.base){setBase(p.base);setDraftBase(p.base);}if(typeof p.saveFolder==='string')setSaveFolder(p.saveFolder);if(['library','references','create','bulk','standalone','settings'].includes(p.activeTab))setTab(p.activeTab);else if(p.workspace===true)setTab(composerMode.bulk?'bulk':'create');if(p.prompt)setPrompt(p.prompt);if(p.duration)setDuration(p.duration);if(p.aspect)setAspect(p.aspect);if(p.quality)setQuality(p.quality);const tp=JSON.parse(localStorage.getItem('pocket-templates')||'[]');if(Array.isArray(tp))setEnabledTemplates(tp);}catch{}try{const settings=JSON.parse(localStorage.getItem('pocket-settings')||'{}');const saved=readProjectDraft(localStorage,typeof settings.saveFolder==='string'?settings.saveFolder:'');if(saved)applyDraft(saved,false);}catch(error){try{const settings=JSON.parse(localStorage.getItem('pocket-settings')||'{}');blockedDrafts.current.add(settings.saveFolder||'');}catch{blockedDrafts.current.add('');}setMessage((error as Error).message);}setReady(true);},[]);
 useEffect(()=>{if(ready){localStorage.setItem('pocket-settings',JSON.stringify({base,prompt,negativePrompt,guidance,qwenTurbo,duration,aspect,quality,mode,saveFolder,activeTab:tab,workspace:tab==='create'||tab==='bulk'}));localStorage.setItem('pocket-templates',JSON.stringify(enabledTemplates));}},[ready,base,prompt,negativePrompt,guidance,qwenTurbo,duration,aspect,quality,mode,enabledTemplates,saveFolder,tab]);
 useEffect(()=>{try{localStorage.setItem('pocket-compose-draft',JSON.stringify({text:bulkDraft,format:bulkFormat}));}catch{setMessage('This browser could not save the bulk draft. Copy important prompts before closing.');}},[bulkDraft,bulkFormat]);
 useEffect(()=>{if(ready&&vault.loaded&&saveFolder&&!vault.folders.some(folder=>folder.id===saveFolder))chooseProject('');},[ready,vault.loaded,vault.folders,saveFolder]);
 useEffect(()=>{if(vault.legacyLocked){setCurrent(null);setPrompt('');setFile(null);return;}if(vault.loaded){const currentJob=jobs.find(j=>j.id===current);if(!currentJob||!['queued','running','unknown'].includes(currentJob.state)){const candidates=jobs.filter(j=>['queued','running','unknown'].includes(j.state)).sort((a,b)=>a.created-b.created);const pending=candidates.find(j=>j.state==='running')||candidates[0];if(pending)setCurrent(pending.id);}}},[vault.legacyLocked,vault.loaded,jobs.length,jobs.map(j=>j.state).join('|')]);
 useEffect(()=>{if(!file){setPreview('');return;}const u=URL.createObjectURL(file);setPreview(u);return()=>URL.revokeObjectURL(u);},[file]);
 const activeCharacterIds=currentCharacterIds(vault.characters,vault.characterIds,base);
 function shotOptions(){return {duration,mode,characters:vault.characters,selectedIds:activeCharacterIds,base};}
 const refProfile=mode==='r2v'?'i'+vault.characters.filter(c=>activeCharacterIds.includes(c.id)&&c.image).length+'-a'+vault.characters.filter(c=>activeCharacterIds.includes(c.id)&&c.audio).length:undefined;
 const cancellationPending=jobs.some(j=>j.base===base&&j.cancelRequested);
 const bulkCancelStatus=bulkCancelMessage&&!bulkCancelBusy&&!jobs.some(j=>j.cancelRequested)&&!bulkCancelMessage.startsWith('Could not save')?'Bulk cancellation confirmed. Queued shots stopped.':bulkCancelMessage;
 useEffect(()=>{if(bulkCancelStatus!=='Bulk cancellation confirmed. Queued shots stopped.')return;const timer=setTimeout(()=>setBulkCancelMessage(previous=>previous===bulkCancelMessage?'':previous),5000);return()=>clearTimeout(timer);},[bulkCancelStatus,bulkCancelMessage]);
 const statusPollAt=useRef(new Map<string,number>());
 const pendingKey=jobs.filter(j=>j.cancelRequested||['queued','running','unknown'].includes(j.state)).map(j=>j.id+(j.cancelRequested?'!':'')).join(',');
 useEffect(()=>{
  if(vault.legacyLocked||!pendingKey)return;
  let gone=false,polling=false,visibilityRevision=0;
  let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   if(polling||gone)return;
   if(document.hidden){statusPollAt.current.clear();if(!gone)timer=setTimeout(poll,5000);return;}
   polling=true;
   try{
    const pending=jobs.filter(job=>job.cancelRequested||['queued','running','unknown'].includes(job.state));
    for(const url of new Set(pending.map(job=>job.base))){
     const cancelled=pending.filter(job=>job.base===url&&job.cancelRequested&&job.batchId);
     if(cancelled.length&&!cancelInFlight.current){
      for(const batchIds of chunks([...new Set(cancelled.map(job=>job.batchId!))],100)){
       const result:BatchCancellation=await api(url,'cancel_batches',{batch_ids:batchIds});
       if(gone)return;
       setJobs(previous=>previous.map(job=>applyBatchCancellation(job,url,result)));
      }
     }
     const ids=pending.filter(job=>job.base===url&&!job.cancelRequested).map(executionId);
     for(const group of chunks(ids,100)){
      const revision=visibilityRevision,observedAt=Date.now(),last=statusPollAt.current.get(url),continuous=!!last&&observedAt-last<20000;
      const data=await api(url,'statuses',{ids:group});
      statusPollAt.current.set(url,observedAt);
      if(gone)return;
      setJobs(previous=>previous.map(job=>{
       const status=job.base===url?data.statuses[executionId(job)]:undefined;
       return status&&!job.cancelRequested&&['queued','running','unknown'].includes(job.state)?mergeJobStatus(job,status,Date.now(),continuous&&revision===visibilityRevision&&!document.hidden):job;
      }));
      const selected=pending.find(j=>j.id===current);const status=selected?data.statuses[executionId(selected)]:undefined;
      if(status)setJobMessage(status.state==='queued'?'Waiting in queue · position '+status.position:status.state==='running'?'Generating on your RunPod GPU':status.state==='unknown'?'Job not found. Check this pod’s queue.':'');
     }
    }
   }catch(error){if(!gone)setJobMessage('Connection interrupted. Cancellation requests will retry when RunPod is reachable. '+(error as Error).message);}finally{polling=false;}
   if(!gone)timer=setTimeout(poll,5000);
  };
  void poll();
  const resume=()=>{visibilityRevision++;statusPollAt.current.clear();if(!document.hidden){clearTimeout(timer);void poll();}};document.addEventListener('visibilitychange',resume);
  return()=>{gone=true;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
 },[pendingKey,vault.legacyLocked,current]);
 useEffect(()=>{function leave(){if(document.hidden){setPrivateOpen(false);setPrivatePrompt(false);setTab(t=>t==='private'?'library':t);}}document.addEventListener('visibilitychange',leave);return()=>document.removeEventListener('visibilitychange',leave);},[]);

 const connectionAttempt=useRef(0);
 async function connectModel(url:string,selectedMode:string,selectedTurbo=qwenTurbo){setConnectionEnabled(true);localStorage.setItem('pocket-connection-enabled','on');const attempt=++connectionAttempt.current;setChecking(true);setMessage('');setConnected(false);try{const origin=new URL(url.trim()).origin;const d=await api(origin,'connect',{mode:selectedMode,qwenTurbo:isLocal&&selectedMode==='qwen'&&selectedTurbo});if(attempt!==connectionAttempt.current)return;setBase(origin);setDraftBase(origin);setConnected(true);if(!isLocal)sharePreference('connection',origin);setDevice(d.device);setTurboReady(d.turboReady);if(!d.turboReady)setTurbo(false);}catch(e){if(attempt===connectionAttempt.current)setMessage((e as Error).message);}finally{if(attempt===connectionAttempt.current)setChecking(false);}}
 const localReconnectStarted=useRef(false);
 useEffect(()=>{if(!ready||localReconnectStarted.current||!connectionEnabled)return;localReconnectStarted.current=true;try{const saved=JSON.parse(localStorage.getItem('pocket-settings')||'{}');const address=(!isLocal&&preferredRunPodBase())||saved.base;if(address)void connectModel(address,saved.mode||(isLocal?'image':'video'),saved.qwenTurbo===true);}catch{}},[ready]);
 useEffect(()=>{if(isLocal||!connectionEnabled||!ready||connected||checking||podPower.pods.some(p=>p.status==='EXITED'&&base==='https://'+p.id+'-'+podPower.port+'.proxy.runpod.net'))return;const retry=()=>{const address=preferredRunPodBase();if(address&&!document.hidden)void connectModel(address,mode);};const timer=setInterval(retry,30000);window.addEventListener('online',retry);return()=>{clearInterval(timer);window.removeEventListener('online',retry);};},[ready,connectionEnabled,connected,checking,mode,podPower.pods,podPower.port]);
 function toggleConnection(){if(connected||checking){podPower.stopChecking();setConnectionEnabled(false);localStorage.setItem('pocket-connection-enabled','off');connectionAttempt.current++;setConnected(false);setChecking(false);}else{setConnectionEnabled(true);localStorage.setItem('pocket-connection-enabled','on');const address=base||draftBase||preferredRunPodBase()||'';if(address)void connectModel(address,mode);else{setPodPanel(false);setTab('settings');}}}
 async function pauseShots(targets:Job[],kind:'now'|'after'){const releases:(()=>Promise<void>)[]=[];try{for(const address of new Set(targets.map(j=>j.base)))releases.push(await podPower.beginQueueAddition(address));await queuePause.pause(targets,kind);}catch(e){setJobMessage((e as Error).message);}finally{for(const release of releases)await release();}}
 async function resumeShots(targets:Job[]){const releases:(()=>Promise<void>)[]=[];try{for(const address of new Set(targets.map(j=>j.base)))releases.push(await podPower.beginQueueAddition(address));await queuePause.resume(targets);}catch(e){setJobMessage((e as Error).message);}finally{for(const release of releases)await release();}}
 async function connect(){await connectModel(draftBase,mode);}
 function switchMode(next:string,selectedQwenTurbo=qwenTurbo){if(next===mode)return;setMode(next);setAspect((next==='image'||next==='qwen')?'square':'landscape');setConnected(false);setFile(null);setCurrent(null);setMessage('');if(base)void connectModel(base,next,selectedQwenTurbo);}
 async function useAsReference(j:Job){if(!j.files?.length)return;setBusy(true);setMessage('');try{const blob=await localMedia.ensure(j,j.files[0]);if(blob.size>15*1024*1024)throw new Error('Reference image must be under 15 MB.');setMode('video');setCurrent(null);setPrompt('');setFile(new File([blob],j.files[0].filename,{type:blob.type}));setSingleOverride(true);setTab('create');if(base)await connectModel(base,'video');}catch(e){setMessage((e as Error).message);setTab(composerMode.bulk?'bulk':'create');}finally{setBusy(false);}}
 async function generate(){setMessage('');if(cancelInFlight.current||cancellationPending){setMessage('Finish cancelling the previous batch on this RunPod before submitting new prompts.');return;}if(vault.legacyLocked){setTab('library');return;}if(!vault.loaded){setMessage('Gallery is loading. Please wait.');return;}if(!connected){setTab('settings');setMessage('Connect your RunPod first.');return;}if(!prompt.trim()){setMessage('Write a prompt first.');return;}setBusy(true);setBulkCancelMessage('');let finishAddition:(()=>Promise<void>)|undefined;try{finishAddition=await podPower.beginQueueAddition(base);const shot=planShot(prompt,shotOptions());const references=shot.references;let image='';if(file&&mode!=='r2v'){const form=new FormData();form.append('base',base);form.append('image',file);const r=await fetch('/api/comfy',{method:'POST',body:form});const d:any=await r.json();if(!r.ok||d.error)throw new Error(d.error||'Image upload failed.');image=(d.subfolder?d.subfolder+'/':'')+d.name;}
 const usedSeed=seed.trim()?Number(seed):newSeed();const effectivePrompt=referencePrompt(applyTemplates(shot.prompt,enabledTemplates,isImage?'image':'video'),references);const d=await api(base,'generate',{prompt:effectivePrompt,negativePrompt:isQwen?(qwenTurboEnabled?'':negativePrompt):undefined,guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,duration:shot.duration,aspect,quality,turbo,seed:usedSeed,image,mode,qwenTurbo:qwenTurboEnabled,references});const j:Job={device:device||base,turbo:!isImage&&turbo,referenceUsed:isR2V?!!(references.images.length||references.audios.length):!!image,referenceProfile:isR2V?'i'+references.images.length+'-a'+references.audios.length:undefined,referenceCharacterIds:isR2V?shot.characterIds:undefined,durationMapped:true,mode:isImage?'image':'video',workflowId,workflowName:modelName,basePrompt:prompt,negativePrompt:isQwen?(qwenTurboEnabled?'':negativePrompt):undefined,guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,templates:enabledTemplates,folder:vault.folders.some(f=>f.id===saveFolder)?saveFolder:undefined,seedMapped:true,id:d.prompt_id,base,prompt:effectivePrompt,created:Date.now(),state:'queued',duration:shot.duration,aspect,quality,seed:usedSeed};setJobs(prev=>[j,...prev]);setCurrent(j.id);setFocusJobKey(j.id);setJobMessage('Submitted to ComfyUI');}catch(e){setMessage((e as Error).message);}finally{await finishAddition?.();setBusy(false);}}
 async function enqueueBulk(prompts:string[]){
 setMessage('');if(!connected||vault.legacyLocked||!vault.loaded){setTab(vault.legacyLocked?'library':'settings');return;}if(bulkState.adding||cancelInFlight.current||cancellationPending)return;setBulkCancelMessage('');stopBulk.current=false;setCurrent(null);const batchId=localId();setBulkState({adding:true,added:0,total:prompts.length,error:'',finished:false});let added=0;let finishAddition:(()=>Promise<void>)|undefined;
 try{finishAddition=await podPower.beginQueueAddition(base);const shots=planShots(prompts,shotOptions());let image='';if(file&&mode!=='r2v'){const form=new FormData();form.append('base',base);form.append('image',file);const r=await fetch('/api/comfy',{method:'POST',body:form});const d:any=await r.json();if(!r.ok||d.error)throw new Error(d.error||'Image upload failed.');image=(d.subfolder?d.subfolder+'/':'')+d.name;}
 const plans=shots.map((shot,index)=>({...shot,index,prompt:referencePrompt(applyTemplates(shot.prompt,enabledTemplates,isImage?'image':'video'),shot.references),basePrompt:prompts[index],seed:seed.trim()?Number(seed):newSeed()}));
 const placeholders:Job[]=plans.map(p=>({id:'pending-'+batchId+'-'+p.index,batchId,batchIndex:p.index,base,mode:isImage?'image':'video',workflowId,workflowName:modelName,basePrompt:p.basePrompt,negativePrompt:isQwen?(qwenTurboEnabled?'':negativePrompt):undefined,guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,prompt:p.prompt,templates:enabledTemplates,folder:saveFolder||undefined,created:Date.now(),state:'staging',duration:p.duration,aspect,quality,seed:p.seed,seedMapped:true,durationMapped:true,device:device||base,turbo:!isImage&&turbo,referenceUsed:isR2V?!!(p.references.images.length||p.references.audios.length):!!image,referenceProfile:isR2V?'i'+p.references.images.length+'-a'+p.references.audios.length:undefined,referenceCharacterIds:isR2V?p.characterIds:undefined}));
 setJobs(prev=>[...placeholders,...prev]);
 for(const group of chunks(plans,5)){if(stopBulk.current)break;setJobs(prev=>prev.map(job=>job.batchId===batchId&&group.some(item=>item.index===job.batchIndex)?{...job,state:'submitting'}:job));
 let d:any;try{bulkRequest.current=api(base,'bulk',{batch_id:batchId,items:group.map(p=>({index:p.index,prompt:p.prompt,seed:p.seed,duration:p.duration,references:p.references})),negativePrompt:isQwen?(qwenTurboEnabled?'':negativePrompt):undefined,guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,mode,qwenTurbo:qwenTurboEnabled,duration,aspect,quality,turbo,image});d=await bulkRequest.current;}catch(e){setJobs(prev=>prev.map(j=>j.batchId===batchId&&group.some(p=>p.index===j.batchIndex)?{...j,state:'submission_unknown'}:j));throw new Error('Connection interrupted while adding prompts. Use Recover queue status before trying again. '+(e as Error).message);}
 setJobs(prev=>prev.map(j=>{if(j.batchId!==batchId||!group.some(p=>p.index===j.batchIndex))return j;const result=d.items.find((x:any)=>x.index===j.batchIndex);return result?{...j,id:result.id,state:'queued'}:{...j,state:'submission_unknown'};}));if(d.items[0]){setCurrent(old=>old||d.items[0].id);if(added===0)setFocusJobKey(batchId+':'+d.items[0].index);}added+=d.items.length;setBulkState({adding:true,added,total:prompts.length,error:'',finished:false});if(d.partial_error)throw new Error(d.partial_error);}
 setBulkState({adding:false,added,total:prompts.length,error:added<prompts.length?'Stopped adding remaining prompts.':'',finished:added===prompts.length});
 }catch(e){setBulkState({adding:false,added,total:prompts.length,error:(e as Error).message,finished:false});}finally{await finishAddition?.();bulkRequest.current=null;setJobs(prev=>prev.map(j=>j.batchId===batchId&&j.state==='staging'?{...j,state:'cancelled',cancelRequested:undefined}:j));}}
 async function recoverBulk(){setRecovering(true);try{const pending=jobs.filter(j=>j.batchId&&!j.cancelRequested&&['submitting','submission_unknown'].includes(j.state));const batches=[...new Set(pending.map(j=>j.base+'|'+j.batchId))];for(const key of batches){const [url,batchId]=key.split('|');const d=await api(url,'recover_batch',{batch_id:batchId});setJobs(prev=>prev.map(j=>{if(j.batchId!==batchId||j.base!==url||j.cancelRequested||!['submitting','submission_unknown'].includes(j.state))return j;const found=d.items.find((x:any)=>x.index===j.batchIndex);return found?{...j,id:found.id,state:'queued'}:j;}));}setBulkState(prev=>({...prev,error:'Queue status recovered where available. Unconfirmed items were not automatically resubmitted.'}));}catch(e){setBulkState(prev=>({...prev,error:(e as Error).message}));}finally{setRecovering(false);}}
 async function cancelBulk(batchId?:string){
  if(queuePause.busy||cancelInFlight.current||vault.legacyLocked||!vault.loaded)return;
  const targets=jobs.filter(job=>!job.hidden&&(job.folder||'')===saveFolder&&canCancelBulk(job)&&(!batchId||job.batchId===batchId));
  if(!targets.length)return;
  const groups=new Map<string,string[]>();
  for(const job of targets)groups.set(job.base,[...new Set([...(groups.get(job.base)||[]),job.batchId!])]);
  stopBulk.current=true;
  cancelInFlight.current=true;
  setBulkCancelBusy(true);
  setBulkCancelMessage('Cancelling queued and running shots…');
  try{
   // Persist intent before contacting a pod so an offline cancellation survives reload.
   vault.saveProjectChanges({jobs:jobs.map(job=>groups.get(job.base)?.includes(job.batchId||'')&&canCancelBulk(job)?{...job,cancelRequested:true,error:'Cancellation pending. Connect the original RunPod to finish stopping this batch.'}:job),folders:vault.folders,characters:vault.characters,characterIds:vault.characterIds});
   // A request already being submitted must finish before its batch is removed.
   await bulkRequest.current?.catch(()=>{});
   setBulkState(previous=>({...previous,finished:false}));
   let failed=false;
   let stopping=false;
   for(const [url,batchIds] of groups){
    try{
     for(const group of chunks(batchIds,100)){
      const result:BatchCancellation=await api(url,'cancel_batches',{batch_ids:group});
      setJobs(previous=>previous.map(job=>applyBatchCancellation(job,url,result)));
      stopping ||= result.items.some(item=>item.state==='running'||item.state==='queued');
     }
    }catch{failed=true;}
   }
   setBulkCancelMessage(failed?'Cancel pending. Keep the app open and connect the original RunPod; cancellation will retry automatically.':stopping?'Queue cleared. Waiting for RunPod to finish stopping the running shot.':'Bulk cancellation confirmed. Queued shots stopped.');
  }catch(error){setBulkCancelMessage('Could not save cancellation. '+(error as Error).message);}
  finally{cancelInFlight.current=false;setBulkCancelBusy(false);}
 }
 async function cancel(target:Job){
  if(queuePause.busy||cancelling.includes(target.id))return;
  setCancelling(ids=>[...ids,target.id]);
  try{
   await api(target.base,'cancel',{id:executionId(target)});
   setJobs(prev=>prev.map(j=>j.id===target.id&&j.base===target.base&&['queued','running','unknown'].includes(j.state)?{...j,state:'cancelled'}:j));
  }catch(e){setJobMessage('Could not stop this generation. '+(e as Error).message);}
  finally{setCancelling(ids=>ids.filter(id=>id!==target.id));}
 }
 function selectFile(f?:File){if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>15*1024*1024){setMessage('Choose a JPG, PNG or WebP under 15 MB. On iPhone, export HEIC photos as JPG first.');return;}setFile(f);setMessage('');}
 function reuse(j:Job){if(!chooseProject(j.folder||''))return;const next=j.workflowId?.startsWith('builtin-qwen-image21')?'qwen':j.workflowId==='builtin-r2v'?'r2v':j.mode==='image'?'image':'video';const variant=j.workflowId==='builtin-qwen-image21-turbo';if(next!==mode)switchMode(next,variant);if(isLocal&&next==='qwen'){setQwenTurbo(variant);if(next===mode&&base)void connectModel(base,'qwen',variant);}setPrompt(j.basePrompt||j.prompt);setNegativePrompt(j.negativePrompt||'');setGuidance(j.guidance??(j.negativePrompt?3:1));setEnabledTemplates(j.templates||[]);setDuration(j.duration);setQuality(j.quality);setAspect(j.aspect);setSeed(String(j.seed));if(j.workflowId==='builtin-r2v')vault.setCharacterIds(j.referenceCharacterIds||[]);setTurbo(!!j.turbo);setSaveFolder(j.folder||'');setFile(null);setSingleOverride(true);setTab('create');setCurrent(j.id);}
 const standalone=tab==='standalone';
 const isBulk=!singleOverride&&(tab==='bulk'||(tab==='create'||standalone)&&composerMode.bulk);
 const isCreation=tab==='create'||tab==='bulk';
 const recentJob=job&&(job.folder||'')===saveFolder?job:
  jobs.find(item=>!item.hidden&&(item.folder||'')===saveFolder);
 useLayoutEffect(()=>{const page=pageRef.current;if(page){page.scrollTop=0;page.scrollLeft=0;page.querySelectorAll<HTMLElement>('.character-list,.device-reference-list').forEach(el=>{el.scrollTop=0;});}if(isLocal)window.scrollTo({top:0,left:0,behavior:'instant'});},[tab,navigationKey]);
 useEffect(()=>{if(tab==='references')setReferencesVisited(true);},[tab]);
 function captureDraft():ProjectDraft{return {prompt,bulkDraft,bulkFormat,mode,qwenTurbo,negativePrompt,guidance,enabledTemplates,duration,aspect,quality,turbo,seed,characterIds:vault.characterIds};}
 function applyDraft(draft:ProjectDraft,reconnect=true){
  const changed=draft.mode!==mode||draft.qwenTurbo!==qwenTurbo;
  setPrompt(draft.prompt);setBulkDraft(draft.bulkDraft);setBulkFormat(draft.bulkFormat as BulkFormat);setMode(draft.mode);setQwenTurbo(draft.qwenTurbo);setNegativePrompt(draft.negativePrompt);setGuidance(draft.guidance);setEnabledTemplates(draft.enabledTemplates);setDuration(draft.duration);setAspect(draft.aspect);setQuality(draft.quality);setTurbo(draft.turbo);setSeed(draft.seed);vault.setCharacterIds(draft.characterIds);
  if(reconnect&&changed){setConnected(false);if(base&&!active&&!busy)void connectModel(base,draft.mode,draft.qwenTurbo);}
 }
 const draftNow=useRef({project:saveFolder,draft:captureDraft(),ready:false});draftNow.current={project:saveFolder,draft:captureDraft(),ready:ready&&vault.loaded&&!vault.legacyLocked};
 const draftFiles=useRef(new Map<string,File|null>());
 useEffect(()=>{
  if(!ready||!vault.loaded||vault.legacyLocked)return;
  if(blockedDrafts.current.has(saveFolder)){setDraftSave('error');return;}
  setDraftSave('saving');
  const timer=setTimeout(()=>{try{const current=draftNow.current;if(current.ready&&!blockedDrafts.current.has(current.project)){saveProjectDraft(localStorage,current.project,current.draft);setDraftSave('saved');}}catch{setDraftSave('error');setMessage('This project draft could not be saved on this device. Copy important prompts before closing.');}},350);
  return()=>clearTimeout(timer);
 },[ready,vault.loaded,vault.legacyLocked,saveFolder,prompt,bulkDraft,bulkFormat,mode,qwenTurbo,negativePrompt,guidance,enabledTemplates,duration,aspect,quality,turbo,seed,vault.characterIds]);
 useEffect(()=>{
  const flush=()=>{const current=draftNow.current;if(current.ready&&!blockedDrafts.current.has(current.project))try{saveProjectDraft(localStorage,current.project,current.draft);}catch{setMessage('This project draft could not be saved on this device.');}};
  const hide=()=>{if(document.hidden)flush();};window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',hide);
  return()=>{window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',hide);};
 },[]);
 function markProject(id:string){if(!id)return;const next={...recent,[id]:Date.now()};setRecent(next);try{localStorage.setItem('pocket-recent-projects',JSON.stringify(next));}catch{setMessage('This browser could not remember recent projects.');}}
 function chooseProject(id:string){
  if(id!==saveFolder){
   try{if(blockedDrafts.current.has(saveFolder))throw Error('The saved draft needs recovery before switching projects. Copy this prompt first.');saveProjectDraft(localStorage,saveFolder,captureDraft());const next=readProjectDraft(localStorage,id)||freshProjectDraft(captureDraft());draftFiles.current.set(saveFolder,file);applyDraft(next);setFile(draftFiles.current.get(id)||null);setSaveFolder(id);}catch(error){setMessage((error as Error).message);return false;}
  }
  markProject(id);return true;
 }
 function newProject(name:string){const folder={id:localId(),name};vault.saveProjectChanges({jobs:vault.jobs,folders:[...vault.folders,folder],characters:vault.characters,characterIds:vault.characterIds});if(!chooseProject(folder.id))throw Error('Project created, but the previous draft needs attention before switching.');setSingleOverride(false);setTab(composerMode.bulk?'bulk':'create');setComposeRequest(n=>n+1);}
 function navigate(next:string){setNavigationKey(value=>value+1);setTab(next);}

 const lockedForSubmit=busy||refBusy||checking||bulkState.adding||bulkCancelBusy||queuePause.busy;
 function openProject(project?:string){setSingleOverride(false);if(!chooseProject(project||''))return false;setMessage('');setTab(composerMode.bulk?'bulk':'create');return true;}
 function openCreate(project?:string){if(project){openProject(project);return;}setSingleOverride(false);if(!chooseProject(''))return;setMessage('');setTab('standalone');}
 const nav=[
  {id:'library',label:'Projects',icon:Film},
  {id:'references',label:'References',icon:UserRound},
  {id:'create',label:'Studio',icon:Clapperboard},
  {id:'standalone',label:'Quick create',icon:Plus},
  {id:'settings',label:'Settings',icon:Settings2},
 ];
 const qualityControl=<RenderQuality value={quality} onChange={setQuality} disabled={lockedForSubmit} dimensions={dims} aspect={aspect}/>;
 const composer=<>
 {composerMode.error&&<p className="error" role="status">{composerMode.error}</p>}
 <details className="workspace-settings"><summary>{modelName} · {isImage?'Image':duration+'s default'} · {quality}</summary><div className="mode-switch" aria-label="Generation type"><button disabled={checking||busy||refBusy||!!active||bulkState.adding} className={mode==='video'?'active':''} onClick={()=>switchMode('video')}><Film size={16}/><span>Video<small>MiniMax H3</small></span>{mode==='video'&&<Check size={14}/>}</button><button disabled={checking||busy||refBusy||!!active||bulkState.adding} className={isR2V?'active':''} onClick={()=>switchMode('r2v')}><Film size={16}/><span>Reference<small>Photos + voices</small></span>{isR2V&&<Check size={14}/>}</button><button disabled={checking||busy||refBusy||!!active||bulkState.adding} className={mode==='image'?'active':''} onClick={()=>switchMode('image')}><ImagePlus size={16}/><span>Image<small>Z-Image Turbo</small></span>{mode==='image'&&<Check size={14}/>}</button><button disabled={checking||busy||refBusy||!!active||bulkState.adding} className={isQwen?'active':''} onClick={()=>switchMode('qwen')}><ImagePlus size={16}/><span>Qwen Image<small>{qwenTurboEnabled?'2.1 Turbo · 8 steps':'2.1 · negative prompt'}</small></span>{isQwen&&<Check size={14}/>}</button></div><div className="workflow-current-label">{isBulk?'Bulk generation':'Single generation'} · {modelName}</div></details>
 {!connected&&<button className="connect-banner" onClick={()=>setTab('settings')}><span className="banner-icon"><Wifi size={19}/></span><span><strong>Connect your RunPod.</strong><small>Check your connection before creating.</small></span><ArrowUpRight size={20}/></button>}
 {isR2V&&<ReferenceSelector characters={vault.characters} selected={vault.characterIds} base={base} disabled={busy||checking||refBusy||bulkState.adding} onSelected={vault.setCharacterIds} onManage={()=>navigate('references')}/>}
<section className="panel editor">{!isBulk&&<><div className="prompt-entry-heading"><label className="field-label" htmlFor="prompt">Your prompt <span>{isImage?'Describe the subject, light & style.':'Include dialogue & sound, if you like.'}</span></label><div className="prompt-tools"><PasteButton onPaste={setPrompt} disabled={lockedForSubmit}/><button className="text-button" onClick={()=>setPrompt('')} disabled={lockedForSubmit||!prompt}>Clear</button></div></div><textarea id="prompt" maxLength={20000} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder={isImage?'A cinematic portrait beside a rainy café window. Warm light, natural skin texture, soft reflections…':'A rain-soaked city at midnight. A stranger steps off the last bus… Describe the scene, camera, movement and sound.'}/><div className="prompt-footer"><span>{prompt.length.toLocaleString()} / 20,000</span><span className="draft-save-status" data-state={draftSave} role="status">{draftSave==='saved'?'Draft saved on this device':draftSave==='saving'?'Saving draft…':draftSave==='error'?'Draft not saved':''}</span></div><ImprovePrompt service={aiAssistant} prompt={prompt} context={JSON.stringify({model:modelName,mode,duration:isImage?undefined:duration,aspect,quality,references:isR2V?activeCharacterIds.map((id,index)=>({name:vault.characters.find(c=>c.id===id)?.name,picture:index+1})):[]})} onUse={setPrompt}/><ShotPreview prompts={prompt.trim()?[prompt]:[]} options={shotOptions()}/><div className="ideas">{(isImage?['Cinematic portrait','Rainy city','Product photography']:samples).map((s,i)=><button key={s} onClick={()=>setPrompt(isImage?['Cinematic close-up portrait of an adult woman with wavy brown hair beside a rainy café window. Navy wool coat, thoughtful expression, natural skin texture, warm light, shallow depth of field, realistic photography. No text or logos.','A quiet Canadian city street at midnight after rain. Empty sidewalks, warm café lights reflected on wet pavement, a bus stop in the distance, cinematic wide shot, realistic photography. No text or logos.','Studio product photograph of a matte black perfume bottle on dark wet stone, narrow warm backlight, subtle water droplets, precise reflections and deep shadows. Premium editorial photography, no label, no text.'][i]:samplePrompts[i])}><Sparkles size={11}/>{s}</button>)}</div></>}
 <div hidden={!isBulk}><BulkPanel beforeQueue={qualityControl} onCancel={cancelBulk} cancelling={bulkCancelBusy} cancelMessage={bulkCancelStatus} alwaysOpen showQueue={standalone} text={bulkDraft} onText={setBulkDraft} format={bulkFormat} onFormat={setBulkFormat} jobs={jobs.filter(j=>!j.hidden&&(j.folder||'')===saveFolder)} onStart={enqueueBulk} onStop={()=>{stopBulk.current=true;}} state={bulkState} disabled={lockedForSubmit||cancellationPending||!connected||vault.legacyLocked||!vault.loaded} recovering={recovering} onRecover={recoverBulk} shotOptions={shotOptions()} hasUncertain={jobs.some(j=>['submitting','submission_unknown'].includes(j.state))}/></div>
 {supportsReference&&<><input type="file" accept="image/jpeg,image/png,image/webp" ref={fileInput} hidden onChange={e=>selectFile(e.target.files?.[0])}/>{preview?<div className="reference-loaded"><img src={preview} alt="Reference first frame"/><div><strong>{file?.name}</strong><small>Reference first frame</small></div><button className="icon-button" aria-label="Remove reference image" onClick={()=>{setFile(null);if(fileInput.current)fileInput.current.value='';}}><X size={18}/></button></div>:<button className="reference" onClick={()=>fileInput.current?.click()}><ImagePlus size={22}/><span><strong>Add a reference image</strong><small>Optional first frame · JPG, PNG, WebP</small></span><Plus size={18}/></button>}</>}
 {isLocal&&isQwen&&<label className="field-label">Qwen model<select aria-label="Qwen model" value={qwenTurbo?'turbo':'standard'} disabled={busy||checking||!!active||bulkState.adding} onChange={e=>{const enabled=e.target.value==='turbo';setQwenTurbo(enabled);setConnected(false);if(base)void connectModel(base,'qwen',enabled);}}><option value="standard">Qwen 2.1 · Standard · 25 steps</option><option value="turbo">Qwen 2.1 Turbo · 8 steps</option></select></label>}
 {qwenTurboEnabled&&<p className="negative-prompt-help">Turbo uses its fixed 8-step schedule and CFG 1. Negative prompt and automatic prompt enhancement are off.</p>}
 {isQwen&&!qwenTurboEnabled&&<section className="negative-prompt-section"><label className="field-label" htmlFor="negative-prompt">Negative prompt <span>{isBulk?'Applies to every image in this batch.':'Optional · what to avoid.'}</span></label><textarea id="negative-prompt" maxLength={10000} value={negativePrompt} onChange={e=>{setNegativePrompt(e.target.value);if(e.target.value.trim()&&guidance===1)setGuidance(3);}} placeholder="Blurry, distorted hands, text, watermark…"/><p className="negative-prompt-help">Adding a negative prompt sets guidance above 1 so it can affect the image.</p></section>}
 <details className="workspace-settings"><summary>Render settings</summary><Templates kind={isImage?'image':'video'} enabled={enabledTemplates} onChange={setEnabledTemplates}/><div className="section-line"/>{!isImage&&<><div className="setting-row"><label className="field-label" htmlFor="duration">Default duration</label><span className="muted">seconds</span></div><div className="segments duration" id="duration">{[4,5,6,8,10].map(n=><button aria-pressed={duration===n} className={duration===n?'chosen':''} key={n} onClick={()=>setDuration(n)}>{n}s</button>)}</div></>}
 <div><label className="field-label" htmlFor="aspect">Frame</label><select id="aspect" value={aspect} onChange={e=>setAspect(e.target.value)}><option value="landscape">Landscape · 16:9</option><option value="portrait">Portrait · 9:16</option><option value="square">Square · 1:1</option></select></div><div className="size-note">{dims[0]} × {dims[1]} px · {isQwen?(qwenTurboEnabled?'8 steps':'25 steps'):isImage?'8 steps':'24 fps'} <span>{isImage?'One image per prompt.':'Duration rounds to the model’s frame blocks.'}</span></div>

 <button className="advanced-toggle" onClick={()=>setAdvanced(!advanced)} aria-expanded={advanced}><Settings2 size={15}/>Advanced settings<ChevronRight size={15} className={advanced?'rotated':''}/></button>{advanced&&<div className="advanced"><label className="field-label" htmlFor="seed">Seed <span>Empty = random each time</span></label><div className="seed-row"><input id="seed" inputMode="numeric" value={seed} onChange={e=>setSeed(e.target.value.replace(/[^0-9]/g,''))} placeholder="Random"/><button className="icon-button" aria-label="Randomize seed" onClick={()=>setSeed(String(newSeed()))}><RotateCcw size={17}/></button></div>{isQwen&&!qwenTurboEnabled&&<label className="field-label qwen-guidance" htmlFor="qwen-guidance">Qwen guidance (CFG)<input id="qwen-guidance" type="number" min={1} max={10} step={0.1} value={guidance} onChange={e=>setGuidance(Number(e.target.value))}/><span>Use a value above 1 with a negative prompt.</span></label>}{!isImage&&<label className="check-row"><input type="checkbox" checked={turbo} onChange={e=>setTurbo(e.target.checked)} disabled={!turboReady}/><span><strong>Turbo · {isR2V?'4':'8'}-step LoRA</strong><small>{turboReady?'Fewer sampling steps. Results may differ.':'Connect to check if the Turbo LoRA is installed.'}</small></span><Zap size={17}/></label>}</div>}
 </details>{message&&<div className="error" role="alert"><AlertCircle size={17}/><span>{message}</span></div>}{!isBulk&&qualityControl}<button hidden={isBulk} className="generate" onClick={generate} disabled={lockedForSubmit||cancellationPending||!!active||!vault.loaded}>{busy?<LoaderCircle className="spin" size={19}/>:<Sparkles size={19}/>} {busy?(file?'Uploading & submitting…':'Submitting…'):active?'Generation in progress':isImage?'Generate image':'Generate video'}<ArrowUpRight size={19}/></button><p className="cost-note">{vault.legacyLocked?'Gallery is locked. Unlock it before creating. ' : ''}Uses your RunPod GPU. No generation starts until you tap.</p></section>
 <details className="workspace-settings"><summary>Generation timing</summary> <Timing jobs={jobs} current={job} elapsed={0} candidate={{id:'timing-current',guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,mode:isImage?'image':'video',workflowId,base,prompt,created:Date.now(),state:'draft',duration,seed:0,quality,aspect,device:device||base,turbo:!isImage&&turbo,referenceUsed:isR2V?activeCharacterIds.length>0:!!file,referenceProfile:refProfile,durationMapped:true}}/></details>
 </>;
 return <DeviceLibraryProvider value={localMedia}><div className={'shell'+(isLocal?' local-studio-shell':' studio-runpod-shell')+(isCreation?' studio-workspace-shell':'')+(keyboardOpen?' phone-keyboard-open':'')}><header className="topbar"><a href={isLocal?"/local":"/"} className="brand"><span className="brand-icon">{isLocal?<MonitorPlay size={23}/>:<Clapperboard size={23}/>}</span><span>pocket<span className="brand-light"> studio</span><small>{isLocal?'LOCAL · PC':'RunPod'}</small></span></a>{isLocal?<button disabled={galleryBusy||lockedForSubmit} className={'status '+(connected?'online':'')} onClick={()=>setTab('settings')}><span className="dot"/>{checking?'Checking…':connected?(isLocal?'PC connected':'RunPod connected'):(isLocal?'Connect PC':'Connect RunPod')}<ChevronRight size={14}/></button>:<RunPodStatus service={podPower} connected={connected} checking={checking} open={podPanel} onOpen={setPodPanel} enabled={connectionEnabled} onToggle={toggleConnection} disabled={galleryBusy||lockedForSubmit} queueBusy={autoStopQueueBusy(lockedForSubmit,jobs,base)} onSettings={()=>setTab('settings')}/>}</header>
 <nav className="navigation" aria-label="Studio">{nav.map(n=><button key={n.id} disabled={busy||refBusy||bulkState.adding||bulkCancelBusy||queuePause.busy||galleryBusy} className={(tab===n.id||n.id==='create'&&isCreation)?'selected':''} onClick={()=>{setPrivateOpen(false);if(n.id==='library')setMediaProject('');if(n.id==='create'||n.id==='standalone')setSingleOverride(false);if(n.id==='standalone'&&!chooseProject(''))return;navigate(n.id==='create'&&composerMode.bulk?'bulk':n.id);setMessage('');}}><n.icon size={18}/>{n.label}</button>)}</nav>
 <main ref={pageRef}><section className="references-page" hidden={tab!=='references'} aria-label="References"><h1>References</h1><p className="page-intro">Prepare your cast, backgrounds and props before writing prompts. Device copies stay available with the pod off.</p>{(tab==='references'||referencesVisited)&&<MemoReferences characters={vault.characters} selected={vault.characterIds} base={base} connected={connected} disabled={busy||checking||bulkState.adding} locked={vault.legacyLocked||!vault.loaded} onSelected={vault.setCharacterIds} onSave={saveCharacter} onRemoveAll={removeCharacters} onRemove={removeCharacter} onBusy={setRefBusy}/>}</section>{isCreation&&<ProjectWorkspace
   jobs={jobs}
   folders={vault.folders}
   folder={saveFolder}
   bulk={isBulk}
   busy={lockedForSubmit}
   focusJobKey={focusJobKey}
   onFocusConsumed={()=>setFocusJobKey('')}
   onFolder={id=>{setSingleOverride(false);chooseProject(id);}}
   navigationKey={navigationKey}
   composeRequest={composeRequest}
   onComposeConsumed={()=>setComposeRequest(0)}
   recentProjects={recent}
   projectOrder={projectOrder}
   onNewProject={newProject}
   onMode={bulk=>{setSingleOverride(false);composerMode.choose(bulk);setTab(bulk?'bulk':'create');}}
   onProjects={()=>{setMediaProject('');setTab('library');}}
   onManage={()=>{setMediaProject(saveFolder||'unfiled');setTab('library');}}
   onPause={isLocal?undefined:pauseShots}
   onResume={isLocal?undefined:resumeShots}
   pauseBusy={queuePause.busy}
   pauseMessage={queuePause.message}
   onReuse={reuse}
   onCancel={cancel}
   onCancelBulk={cancelBulk}
   bulkCancelBusy={bulkCancelBusy}
   bulkCancelMessage={bulkCancelStatus}
   cancelling={cancelling}
   onReference={useAsReference}
   onRecover={recoverBulk}
   recovering={recovering}
   connectionNote={jobMessage.startsWith('Connection interrupted')||jobMessage.startsWith('Could not')?jobMessage:undefined}
   composer={composer}/> }
 {standalone&&<section className="standalone-create" aria-label="Create">
  <header className="standalone-create-header">
   <h1>Quick create</h1>
   <ProjectPicker folders={vault.folders} value={saveFolder} recent={recent} order={projectOrder} disabled={lockedForSubmit} label="Save to project" runningFolders={[...new Set(jobs.filter(j=>!j.hidden&&j.state==='running').map(j=>j.folder||''))]} onChange={chooseProject} onCreate={newProject}/>
   <div className="composer-modes">
    <button aria-pressed={!composerMode.bulk} disabled={lockedForSubmit} onClick={()=>composerMode.choose(false)}>Single</button>
    <button aria-pressed={composerMode.bulk} disabled={lockedForSubmit} onClick={()=>composerMode.choose(true)}>Bulk</button>
   </div>
  </header>
  <p className="quick-create-intro">Make a quick image or video here. Open a project in Studio to work with its scenes and queue.</p>
  <div className="standalone-create-columns">
   <div>{composer}</div>
   <aside className="standalone-create-aside"><Timing jobs={jobs} current={recentJob} elapsed={0} candidate={{id:'timing-current',guidance:isQwen?(qwenTurboEnabled?1:guidance):undefined,mode:isImage?'image':'video',workflowId,base,prompt,created:Date.now(),state:'draft',duration,seed:0,quality,aspect,device:device||base,turbo:!isImage&&turbo,referenceUsed:isR2V?activeCharacterIds.length>0:!!file,referenceProfile:refProfile,durationMapped:true}}/><section className="panel standalone-result" aria-label="Latest result">
    <h2>Latest result</h2>
    {recentJob?.files?.length?<>
     <LocalMedia job={recentJob} preview alt={creationLabel(recentJob)}/>
     <div className="workspace-preview-actions"><DeviceBadge job={recentJob}/><DownloadButton job={recentJob} label="Save file"/></div>
    </>:<p role="status">{recentJob?creationLabel(recentJob)+' · '+recentJob.state:'Your new creation will appear here.'}</p>}
    {recentJob?.error&&<p className="error">{recentJob.error}</p>}
    {recentJob&&['queued','running'].includes(recentJob.state)&&<button className="button secondary" disabled={cancelling.includes(recentJob.id)} onClick={()=>void cancel(recentJob)}>Stop generation</button>}
    <button className="text-button" disabled={lockedForSubmit} onClick={()=>openProject(saveFolder)}>Open project workspace<ArrowUpRight size={15}/></button>
   </section></aside>
  </div>
 </section>}
 {tab==='settings'&&<section className="settings-page">
  <h1>Settings</h1>
  <div className="settings-primary"><SettingsGroup title="Connection" status={connected?'Connected':'Not connected'} initiallyOpen={!connected}><section className="panel settings-connection" aria-label="RunPod connection">
   <h2><Link2 size={20}/> {isLocal?'Local ComfyUI connection':'RunPod connection'}</h2>
   {isLocal&&<p>On this PC use http://127.0.0.1:8188. On your phone use your private Tailscale Serve HTTPS address. Your connection is saved on this device.</p>}<label className="field-label" htmlFor="base">ComfyUI URL</label>
   <input id="base" type="url" value={draftBase} autoCapitalize="none" autoCorrect="off" spellCheck={false}
    onChange={e=>{setDraftBase(e.target.value);setConnected(false);}} placeholder={isLocal?"http://127.0.0.1:8188 or https://device.tailnet.ts.net":"https://your-pod-8188.proxy.runpod.net"}/>
   {message&&<p className="error" role="alert">{message}</p>}
   <button className="button primary" onClick={connect} disabled={checking||!draftBase.trim()}>
    <Link2 size={16}/>{checking?'Checking pod & models…':'Save & test connection'}
   </button>
   {connected&&<p className="settings-connected" role="status"><Check size={16}/> Connected · {device}</p>}
  </section>
  </SettingsGroup>{!isLocal&&<SettingsGroup title="RunPod power" status={podPower.selectedPod?.status||'Set up access'}><PodControls service={podPower} disabled={lockedForSubmit||cancelling.length>0}/></SettingsGroup>}
  <SettingsGroup title="Device sync"><DeviceSync service={deviceSync}/></SettingsGroup>
  <SettingsGroup title="AI prompt assistant" status={aiAssistant.configured?'Key saved':'Optional'}><AISettings service={aiAssistant}/></SettingsGroup></div>
  <div className="settings-secondary"><SettingsGroup title="Appearance"><ThemeSettings service={theme}/></SettingsGroup>
  <SettingsGroup title="Projects"><section className="panel settings-connection project-grid-settings" aria-label="Projects settings">
   <h2>Projects</h2>
   <label className="field-label project-order-setting">Project dropdown order<select value={projectOrder} onChange={e=>changeProjectOrder(e.target.value as ProjectOrder)}><option value="recent">Recent → Oldest</option><option value="oldest">Oldest → Recent</option><option value="az">A–Z</option><option value="za">Z–A</option></select></label>
   <p className="bulk-note">Recent/Oldest uses your last project visit; A–Z/Z–A uses names with natural number order.</p>
   <div className="two-cols">
    <label className="field-label">Phone columns
     <select value={projectColumns.phone} onChange={e=>changeProjectColumns('phone',Number(e.target.value))}>
      <option value={1}>1 column</option><option value={2}>2 columns</option><option value={3}>3 columns</option>
     </select>
    </label>
    <label className="field-label">{isLocal?'PC columns':'Laptop columns'}
     <select value={projectColumns.laptop} onChange={e=>changeProjectColumns('laptop',Number(e.target.value))}>
      <option value={0}>Automatic</option><option value={2}>2 columns</option><option value={3}>3 columns</option><option value={4}>4 columns</option>
     </select>
    </label>
   </div>
  </section>
  </SettingsGroup><h2 className="settings-section-title">Storage</h2>
  <SettingsGroup title="Device storage & project backup"><DeviceStorage vault={vault}/><FolderExportSettings service={folderExport}/></SettingsGroup>
  <SettingsGroup title="Pod cleanup"><CleanupGuide/></SettingsGroup>
  <SettingsGroup title="Erase this device’s app data"><EraseDeviceSettings disabled={busy||refBusy||galleryBusy||bulkState.adding||!!localMedia.copying}/></SettingsGroup>
  </div>
 </section>}
 {(tab==='library'||tab==='private'&&privateOpen)&&<Gallery projectColumns={projectColumns} onBusy={setGalleryBusy} currentBase={base} key={tab+'-'+mediaProject} initialFolder={mediaProject||undefined} privateView={tab==='private'&&privateOpen} onClosePrivate={()=>{setPrivateOpen(false);setTab('library');void vault.lock().catch(e=>setMessage(e.message));}} vault={vault} busy={busy||!!active} onReuse={reuse} onReference={useAsReference} onCreate={openCreate} onNewProject={newProject} onOpenProject={mediaProject?undefined:openProject}/>}

 <CompletionAlerts showPreferences={tab==='settings'} jobs={jobs} loaded={vault.loaded} locked={vault.legacyLocked} onOpen={()=>{setPrivateOpen(false);setTab('library');}}/><footer className="footer"><button className="footer-brand" disabled={refBusy||galleryBusy} onClick={()=>setPrivatePrompt(true)}>POCKET STUDIO · VERSION 10.3.2</button></footer></main><QueueStrip jobs={jobs} onOpen={target=>{if(openProject(target.folder))setFocusJobKey(target.batchId?target.batchId+':'+target.batchIndex:target.id);}} onPreview={target=>{if(openProject(target.folder))setFocusJobKey(target.batchId?target.batchId+':'+target.batchIndex:target.id);}} onProject={target=>{openProject(target.folder);}} onSave={target=>{if(openProject(target.folder))setFocusJobKey(target.batchId?target.batchId+':'+target.batchIndex:target.id);}}/>{privatePrompt&&<PrivateAccess vault={vault} onClose={()=>setPrivatePrompt(false)} onOpen={()=>{setPrivatePrompt(false);setPrivateOpen(true);setTab('private');}}/>}</div></DeviceLibraryProvider>;
}
