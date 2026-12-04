import 'fake-indexeddb/auto';
import * as referenceCopies from '../src/reference-copies.ts';
import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';import assert from 'node:assert/strict';
import * as model from '../src/reference-import.ts';
const file=name=>new File(['photo'],name,{type:'image/png'});
assert.equal(model.photoName('Martha_Present.png'),'Martha Present');
assert.equal(model.photoErrors([{id:'x',name:' Martha ',file:file('a.png'),state:'ready'}],['martha']).size,1);
assert.equal(model.photoErrors([{id:'x',name:'A',file:file('a.png'),state:'ready'},{id:'y',name:'a',file:file('b.png'),state:'ready'}],[]).size,2);
assert.equal(model.photoErrors([{id:'x',name:'Martha',file:file('a.png'),state:'saved'}],['Martha']).size,0);
assert.equal(model.photoErrors([{id:'x',name:'A',file:new File(['x'],'bad.heic',{type:'image/heic'}),state:'ready'}],[]).size,1);
let next=0,cursor=0,slots=[],deps=[],effects=[],tree,props;const cleanups=[];
const jsx=(type,props)=>({type,props:props||{}}),react={useRef:init=>{const i=cursor++;return slots[i]??(slots[i]={current:init});},useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},useEffect:(fn,d)=>{const i=cursor++;if(!deps[i]||d.some((v,j)=>v!==deps[i][j])){deps[i]=d;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
const scope={exports:{},require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='./reference-import'?model:name==='./reference-copies'?referenceCopies:name==='./media-db'?{storageMessage:e=>e.message}:name==='./gallery-model'?{localId:()=>String(++next)}:{},AbortController,navigator:{clipboard:{readText:async()=> 'Pasted character'}},File,URL};
vm.runInNewContext(ts.transpile(fs.readFileSync('src/MultiReferenceUpload.tsx','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),scope);
function render(){cursor=0;tree=scope.exports.default(props);effects.splice(0).forEach(fn=>fn());return tree;}
function nodes(node){if(arguments.length===0)node=tree;return !node?[]:Array.isArray(node)?node.flatMap(x=>nodes(x)):typeof node==='object'?[node,...nodes(node.props?.children)]:[node];}
const input=()=>nodes().find(n=>n.type==='input'&&n.props.type==='file');
const save=()=>nodes().find(n=>n.type==='button'&&n.props.className==='button primary');
const records=[],busy=[];props={base:'https://pod-a-8188.proxy.runpod.net',connected:true,locked:false,disabled:false,characters:[],onSave:c=>{records.push(c);props={...props,characters:[...props.characters,c]};render();},onBusy:v=>busy.push(v),onClose:()=>{}};
render();render();assert.equal(input().props.multiple,true);
input().props.onChange({target:{files:Array.from({length:11},(_,i)=>file('Character_'+(i+1)+'.png')),value:'photos'}});render();assert.equal(save().props.disabled,false);
let active=0,maxActive=0,requests=[],fail=true;const previousFetch=globalThis.fetch;
globalThis.fetch=async(url,init)=>{active++;maxActive=Math.max(maxActive,active);const photo=init.body.get('image');requests.push({name:photo.name,base:init.body.get('base')});await Promise.resolve();active--;if(photo.name==='Character_5.png'&&fail)return Response.json({error:'Upload failed'},{status:502});return Response.json({name:photo.name,subfolder:'refs'});};
try{
 await save().props.onClick();render();assert.equal(records.length,10);assert.equal(maxActive,1);assert.equal(requests.length,11);assert.equal(busy.at(-1),false);
 fail=false;await save().props.onClick();render();assert.equal(records.length,11);assert.equal(requests.length,12,'Retry uploads only the failed photo');assert.equal(new Set(records.map(c=>c.id)).size,11);assert.equal(records[0].name,'Character 1');assert.ok(records.every(c=>c.base===props.base));
 // A connection change while upload is waiting must not save to the new connection.
 props={...props,base:'https://pod-b-8188.proxy.runpod.net'};render();render();
 input().props.onChange({target:{files:[file('New.png')],value:''}});render();
 let release;globalThis.fetch=async()=>new Promise(resolve=>release=()=>resolve(Response.json({name:'New.png'})));
 const pending=save().props.onClick();for(let i=0;!release&&i<100;i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(release,'Upload starts after the device copy commits');props={...props,base:'https://pod-c-8188.proxy.runpod.net'};render();release();await pending;render();assert.equal(records.length,11,'Connection change aborts before creating a reference record');
 // Offline bulk saves keep files on device without creating pod records or making requests.
 props={...props,connected:false};render();render();input().props.onChange({target:{files:[file('Offline_Emma.png')],value:''}});render();
 globalThis.fetch=async()=>{throw Error('Offline save must not upload');};
 assert.equal(save().props.disabled,false);await save().props.onClick();render();assert.equal(records.length,11);assert.ok((await referenceCopies.listReferenceCopies()).some(c=>c.name==='Offline Emma'&&c.image));
}finally{globalThis.fetch=previousFetch;cleanups.forEach(fn=>fn?.());}
console.log('Reference import verified: 11-photo batch, sequential uploads, filename names, duplicate validation, failed-only retry, stable records and connection-change abort. No live uploads.');
// Editing a saved reference replaces only its name, preserving media and identity.
slots=[];deps=[];effects=[];cleanups.length=0;let clipboard='New character name',edited;
const editorScope={exports:{},require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:{},navigator:{clipboard:{readText:async()=>clipboard}}};
vm.runInNewContext(ts.transpile(fs.readFileSync('src/ReferenceNameEditor.tsx','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),editorScope);
const character={id:'saved',base:'pod',name:'Old name',image:'refs/a.png',audio:'refs/a.wav',audioSeconds:4};
const editorProps={character,characters:[character,{id:'other',base:'pod',name:'Taken'}],disabled:false,onSave:c=>edited=c};
function editorRender(){cursor=0;tree=editorScope.exports.default(editorProps);effects.splice(0).forEach(fn=>fn());}
editorRender();nodes().find(n=>n.type==='button').props.onClick();editorRender();
await nodes().find(n=>n.type==='button'&&nodes(n).includes('Paste')).props.onClick();editorRender();
assert.equal(nodes().find(n=>n.type==='input').props.value,'New character name','Paste replaces the complete old name');
nodes().find(n=>n.type==='button'&&nodes(n).includes('Save name')).props.onClick();assert.deepEqual({...edited,name:character.name},character,'Save preserves existing id, photo and voice');
editorRender();nodes().find(n=>n.type==='button').props.onClick();editorRender();clipboard='Taken';
await nodes().find(n=>n.type==='button'&&nodes(n).includes('Paste')).props.onClick();editorRender();edited=undefined;
nodes().find(n=>n.type==='button'&&nodes(n).includes('Save name')).props.onClick();editorRender();assert.equal(edited,undefined);assert.ok(nodes().some(n=>n.props?.role==='alert'));
console.log('Reference name editing verified: whole-name Paste replacement, existing media/ID preservation and duplicate-name rejection.');
slots=[];deps=[];effects=[];cleanups.length=0;let confirmed=false,removed=[];
const refScope={exports:{},require:name=>name==='react'?{...react,useCallback:fn=>fn}:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='./reference-model'?{currentCharacterIds:(chars,ids,base)=>ids.filter(id=>chars.some(c=>c.id===id&&c.base===base)),characterReferences:()=>({images:[],audios:[]})}:name==='./reference-import'?model:name==='./reference-copies'?referenceCopies:name==='./useReferenceCopies'?{useReferenceCopies:()=>({copies:[],error:''})}:{},confirm:()=>confirmed,AbortController,navigator:{}};
vm.runInNewContext(ts.transpile(fs.readFileSync('src/CharacterReferences.tsx','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),refScope);
let refProps={characters:[{id:'a',base:'pod-a',name:'A'},{id:'b',base:'pod-a',name:'B'},{id:'other',base:'pod-b',name:'Other'}],selected:['a','b','other'],base:'pod-a',connected:true,disabled:false,locked:false,onRemoveAll:ids=>removed=ids,onBusy:()=>{}};
function refRender(){cursor=0;tree=refScope.exports.default(refProps);effects.splice(0).forEach(fn=>fn());}
refRender();const removeAll=()=>nodes().find(n=>n.type==='button'&&nodes(n).includes('Remove all references')).props.onClick();
removeAll();assert.equal(removed.length,0,'Cancelling confirmation preserves references');confirmed=true;removeAll();assert.equal(JSON.stringify(removed),'["a","b"]','Remove all targets current connection only');
removed=[];refProps={...refProps,disabled:true};refRender();removeAll();assert.equal(removed.length,0,'Busy controls cannot clear references');
console.log('Remove-all verified: confirmation cancellation, current-connection scope and busy guard. Uploaded files are never touched.');

// Exercise the device-library controls against the real reference-copy store.
slots=[];deps=[];effects=[];cleanups.length=0;
const deviceCopy=await referenceCopies.saveReferenceCopy({id:'device-library-ui',name:'Reusable actor',base:'https://old-8188.proxy.runpod.net'},{image:file('Reusable.png')});
const deviceBusy=[],restoredCharacters=[];
let deviceProps={copies:[deviceCopy],storageError:'',characters:[],base:'https://new-8188.proxy.runpod.net',connected:false,disabled:false,locked:false,onBusy:value=>deviceBusy.push(value),onSave:c=>{restoredCharacters.push(c);deviceProps={...deviceProps,characters:[...deviceProps.characters.filter(x=>x.id!==c.id),c]};deviceRender();}};
const deviceScope={exports:{},require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='./reference-import'?model:name==='./reference-copies'?referenceCopies:name==='./gallery-model'?{localId:()=>String(++next)}:name==='./media-db'?{storageMessage:e=>e.message}:{},AbortController,confirm:()=>confirmed};
vm.runInNewContext(ts.transpile(fs.readFileSync('src/DeviceReferenceCopies.tsx','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),deviceScope);
function deviceRender(){cursor=0;tree=deviceScope.exports.default(deviceProps);effects.splice(0).forEach(fn=>fn());}
const action=prefix=>nodes().find(n=>n.type==='button'&&nodes(n).some(value=>typeof value==='string'&&value.startsWith(prefix)));
async function until(check){for(let i=0;i<1000&&!check();i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(check(),'Async device-library operation completes');}
deviceRender();assert.equal(action('Upload all to this pod').props.disabled,true,'Offline library cannot attempt a pod upload');
deviceProps={...deviceProps,connected:true};deviceRender();
const fetchBeforeDevice=globalThis.fetch;let releaseDevice;
globalThis.fetch=async()=>new Promise(resolve=>releaseDevice=()=>resolve(Response.json({name:'uploaded.png'})));
action('Upload all to this pod').props.onClick();await until(()=>!!releaseDevice);
deviceProps={...deviceProps,base:'https://replacement-8188.proxy.runpod.net'};deviceRender();releaseDevice();await until(()=>deviceBusy.at(-1)===false);deviceRender();
assert.equal(restoredCharacters.length,0,'Switching pods mid-restore cannot save a reference under the new pod');
assert.ok(await referenceCopies.getReferenceCopy(deviceCopy.id),'Interrupted restore keeps the original device bytes');
let deviceUploads=0;
globalThis.fetch=async(_url,init)=>{deviceUploads++;assert.equal(init.body.get('base'),deviceProps.base);return Response.json({name:'restored.png',subfolder:'inputs'});};
action('Upload all to this pod').props.onClick();await until(()=>deviceBusy.at(-1)===false);deviceRender();
assert.equal(restoredCharacters.length,1);assert.equal(restoredCharacters[0].name,'Reusable actor');assert.equal(restoredCharacters[0].image,'inputs/restored.png');assert.equal(deviceUploads,1);
confirmed=false;action('Remove device copy').props.onClick();assert.ok(await referenceCopies.getReferenceCopy(deviceCopy.id));
confirmed=true;action('Remove device copy').props.onClick();await until(()=>deviceBusy.at(-1)===false);
assert.equal(await referenceCopies.getReferenceCopy(deviceCopy.id),undefined);assert.equal(restoredCharacters.length,1,'Device-only removal leaves uploaded metadata alone');
globalThis.fetch=fetchBeforeDevice;cleanups.forEach(fn=>fn?.());
console.log('Device-reference UI verified: offline upload guard, interrupted pod migration, reusable bulk restore, preserved names and confirmed device-only deletion.');
