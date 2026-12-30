import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';import assert from 'node:assert/strict';
const items=new Map(),events=[],storage={getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
const scope={exports:{},require:name=>name==='./local-mode'?{localStorage:storage}:name==='./media-db'?{mediaKey:(job,file)=>JSON.stringify([job.id,file.filename,file.subfolder||'',file.type||'output'])}:{},window:{dispatchEvent:event=>events.push(event.type)},Event};
vm.runInNewContext(ts.transpile(fs.readFileSync('src/save-status.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),scope);
const {saveStatus,setSkipSaving,exportKey,readyVideo,isSkipped}=scope.exports;
const clip=id=>({id,base:'https://pod',state:'complete',mode:'video',files:[{filename:id+'.mp4',type:'output'}]});const a=clip('a'),b=clip('b');
assert.equal(saveStatus(a),'pending');setSkipSaving([a,b],true);assert.equal(saveStatus(a),'skipped');assert.equal(saveStatus(b),'skipped');setSkipSaving([a],false);assert.equal(saveStatus(a),'pending');assert.equal(isSkipped(b),true);storage.setItem(exportKey(a),'saved');assert.equal(saveStatus(a),'saved');assert.equal(readyVideo({...a,hidden:true}),false);assert.equal(readyVideo({...a,mode:'image'}),false);assert.equal(readyVideo({...a,state:'queued'}),false);assert.equal(readyVideo(a),true);assert.equal(events.length,2);
console.log('Save status: existing exports, pending, skip/restore, bulk and hidden/image exclusions passed.');
