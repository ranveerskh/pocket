import 'fake-indexeddb/auto';
import {IDBObjectStore} from 'fake-indexeddb';
import assert from 'node:assert/strict';
import {exportReferences,readReferenceArchive} from '../src/reference-archive.ts';
import {saveReferenceCopy,listReferenceCopies,importReferenceCopies,setReferenceCollection,getReferenceCopy} from '../src/reference-copies.ts';
import {makeZip} from '../src/project-archive.ts';
const original={id:'original',name:'Emma Young',base:'https://old-pod',image:'old/file.png',audio:'old/voice.wav',audioSeconds:4};
await saveReferenceCopy(original,{image:new File(['photo bytes'],'Emma.png',{type:'image/png'}),audio:new File(['voice bytes'],'Emma.wav',{type:'audio/wav'})});
await setReferenceCollection(original.id,' Film cast ');
const copies=await listReferenceCopies(),backup=await exportReferences(copies),rows=await readReferenceArchive(backup);
assert.equal(rows.length,1);const row=rows[0];assert.equal(row.name,original.name);assert.equal(row.collection,'Film cast');assert.equal(await row.image.text(),'photo bytes');assert.equal(await row.audio.text(),'voice bytes');assert.equal(row.imageName,'Emma.png');assert.equal(row.audioName,'Emma.wav');assert.equal(row.audioSeconds,4);assert.deepEqual(row.characterIds,[]);assert.notEqual(row.id,original.id);assert.ok(!('base' in row));assert.ok(!(await backup.text()).includes('https://old-pod'));
await importReferenceCopies(rows);assert.equal((await listReferenceCopies()).length,2);assert.deepEqual((await getReferenceCopy('original')).characterIds,['original']);
const second=await readReferenceArchive(backup),add=IDBObjectStore.prototype.add;let calls=0;
IDBObjectStore.prototype.add=function(value){if(++calls===2)throw new DOMException('Full','QuotaExceededError');return add.call(this,value);};
try{await assert.rejects(importReferenceCopies([second[0],{...second[0],id:'second'}]),/Full/);}finally{IDBObjectStore.prototype.add=add;}
assert.equal((await listReferenceCopies()).length,2,'Quota abort rolls back all imported files and preserves existing references');
const manifest={format:'pocket-studio-references',version:1,references:[{name:'Emma',image:{path:'references/0-image',name:'Emma.png',mime:'image/png'}}]};
async function zip(m,entries=[]){return makeZip([{name:'references.json',blob:new Blob([JSON.stringify(m)])},...entries]);}
await assert.rejects(readReferenceArchive(await zip(manifest)),/Missing/);
await assert.rejects(readReferenceArchive(await zip({...manifest,references:[{...manifest.references[0],name:'bad|name'}]})),/name/);
await assert.rejects(readReferenceArchive(await zip({...manifest,references:[{name:'X',image:{path:'../secret',name:'x',mime:'image/png'}}]})),/asset/);
await assert.rejects(readReferenceArchive(await zip({...manifest,references:[{name:'X',audio:{path:'references/0-audio',name:'x.wav',mime:'audio/wav'},audioSeconds:50}]},[{name:'references/0-audio',blob:new Blob(['audio'])}])),/duration/);
const good=[{name:'references/0-image',blob:new Blob(['photo'])}];
await assert.rejects(readReferenceArchive(await zip(manifest,[...good,{name:'unexpected',blob:new Blob(['extra'])}])),/Unexpected/);
await assert.rejects(readReferenceArchive(new Blob(['bad ZIP'])));
await assert.rejects(exportReferences([]),/between/);
console.log('Reference backup: photos/voices/names/collections roundtrip, no historical pod credentials/paths, preserved existing copies, atomic quota rollback, missing/unsafe/extra assets and malformed ZIP rejection passed. No network requests.');
