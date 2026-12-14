import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {readProjectDraft,saveProjectDraft,freshProjectDraft} from '../src/project-drafts.ts';
import {database,closeMediaDatabase,encodeMedia,decodeMedia,writeStored,deleteStoredJobs,getStored,writeStoredPoster,getStoredPoster,deleteStoredPosters,storedKeys} from '../src/media-db.ts';
const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
const draft={prompt:'Film A prompt',bulkDraft:'*Scene A*',bulkFormat:'auto',mode:'r2v',qwenTurbo:false,negativePrompt:'',guidance:1,enabledTemplates:['film'],duration:8,aspect:'landscape',quality:'high',turbo:false,seed:'123',characterIds:['maya','julian']};
saveProjectDraft(storage,'a',draft);saveProjectDraft(storage,'b',{...draft,prompt:'Film B',duration:4,characterIds:['elise']});saveProjectDraft(storage,'',{...draft,prompt:'Quick idea'});
assert.equal(readProjectDraft(storage,'a').prompt,'Film A prompt');assert.equal(readProjectDraft(storage,'b').duration,4);assert.deepEqual(readProjectDraft(storage,'a').characterIds,['maya','julian']);assert.equal(readProjectDraft(storage,'').prompt,'Quick idea');
assert.equal(freshProjectDraft(draft).prompt,'');assert.deepEqual(freshProjectDraft(draft).characterIds,[]);assert.equal(freshProjectDraft(draft).quality,'high');assert.equal(draft.prompt,'Film A prompt');
map.set('pocket-project-draft:damaged','{broken');assert.throws(()=>readProjectDraft(storage,'damaged'),/could not be read/);assert.equal(map.get('pocket-project-draft:damaged'),'{broken');
const large='*Scene*'.repeat(90000);saveProjectDraft(storage,'large',{...draft,bulkDraft:large});assert.equal(readProjectDraft(storage,'large').bulkDraft.length,large.length,'Long bulk drafts must never be silently truncated');
assert.throws(()=>saveProjectDraft({setItem(){throw Error('Full')}},'a',draft),/Full/);
console.log('Project drafts: independent prompts/settings/references, Unfiled isolation, new-project defaults, corrupt-copy preservation and full long bulk text passed.');

// Exercise a real v2-to-v3 upgrade, including reference and media preservation.
const old=await new Promise((resolve,reject)=>{const r=indexedDB.open('pocket-device-media',2);r.onupgradeneeded=()=>{const media=r.result.createObjectStore('media',{keyPath:'id'});media.createIndex('owner','owner');r.result.createObjectStore('reference-copies',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
await new Promise((resolve,reject)=>{const tx=old.transaction('reference-copies','readwrite');tx.objectStore('reference-copies').put({id:'cast',image:new Blob(['reference'])});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});old.close();
const db=await database();assert.equal(db.version,3);assert.ok(db.objectStoreNames.contains('posters'));
const media=await encodeMedia('video','a',new Blob(['video']),false,null);await writeStored([media]);
const poster=await encodeMedia('video','a',new Blob(['thumbnail'],{type:'image/jpeg'}),false,null);await writeStoredPoster({...poster,source:'version-one'});
assert.deepEqual(await storedKeys(),['video'],'Thumbnail derivatives must not count as original saved files');
await closeMediaDatabase();assert.equal(await (await decodeMedia(await getStoredPoster('video'),null)).text(),'thumbnail','Poster survives a browser database reopen');
const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);const hidden=await encodeMedia('private','hidden-job',new Blob(['secret face']),true,key);await writeStoredPoster({...hidden,source:'private'});
assert.equal((await getStoredPoster('private')).blob,undefined);await assert.rejects(decodeMedia(await getStoredPoster('private'),null),/Unlock Hidden/);assert.equal(await (await decodeMedia(await getStoredPoster('private'),key)).text(),'secret face');
await deleteStoredPosters('hidden-job');assert.equal(await getStoredPoster('private'),undefined);
await deleteStoredJobs(['a']);assert.equal(await getStored('video'),undefined);assert.equal(await getStoredPoster('video'),undefined);
const currentDB=await database();const references=await new Promise((resolve,reject)=>{const r=currentDB.transaction('reference-copies').objectStore('reference-copies').get('cast');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});assert.equal(await references.image.text(),'reference');await closeMediaDatabase();
console.log('Persistent posters: v2 upgrade, reopen reuse, hidden encryption, cache cleanup and original/reference isolation passed.');

function hookHarness(file,name,globals={}){
 const slots=[],effects=[];let cursor=0,dirty=false;
 const react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},useEffect(run,deps){const i=cursor++;if(!slots[i]||deps.some((x,n)=>!Object.is(x,slots[i].deps[n]))){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>slots[i].cleanup=run());}}};
 const scope={exports:{},require:()=>react,...globals};vm.runInNewContext(ts.transpile(fs.readFileSync(file,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),scope);
 return {render(...args){let result;for(let n=0;n<10;n++){dirty=false;cursor=0;result=scope.exports[name](...args);if(result?.more)result.more.current={};effects.splice(0).forEach(run=>run());if(!dirty)return result;}throw Error('Hook loop');}};
}
let intersection;const page=hookHarness('src/usePageWindow.ts','usePageWindow',{IntersectionObserver:class{constructor(callback){intersection=callback}observe(){}disconnect(){}}});
assert.equal(page.render('film-a',100).limit,24);intersection([{isIntersecting:true}]);assert.equal(page.render('film-a',100).limit,48);assert.equal(page.render('film-b',100).limit,24);const fallback=page.render('film-b',100);fallback.showMore();assert.equal(page.render('film-b',100).limit,48);
let now=1000,timer,listeners=new Map();const document={hidden:false,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
const clock=hookHarness('src/useClock.ts','useClock',{Date:{now:()=>now},document,setInterval:fn=>{timer=fn;return 1},clearInterval:()=>{timer=null}});
assert.equal(clock.render(true),1000);now=2000;timer();assert.equal(clock.render(true),2000);document.hidden=true;now=3000;timer();assert.equal(clock.render(true),2000);document.hidden=false;listeners.get('visibilitychange')();assert.equal(clock.render(true),3000);clock.render(false);assert.equal(timer,null);
console.log('Paging and clocks: 24-card start, scroll/manual growth, project reset, hidden-page suspension and resume catch-up passed.');
