import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {finishClock,readRecentProjects,recentProjects} from '../src/mobile-model.ts';
import {queueRemaining} from '../src/timing.ts';
const now=new Date(2026,11,5,23,55).getTime();
assert.match(finishClock(600,false,2,now,'en-US'),/^Tomorrow 12:05/);
assert.match(finishClock(60,false,1,now,'en-US'),/11:56/);
for(const [seconds,overdue,count] of [[null,false,2],[100,true,2],[100,false,0],[NaN,false,1]])assert.equal(finishClock(seconds,overdue,count,now),null);
const folders=[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}],recent=readRecentProjects('{"a":2,"b":100,"c":"300","bad":-4}');
assert.deepEqual(recent,{a:2,b:100});assert.deepEqual(recentProjects(folders,recent,'oldest').map(x=>x.id),['c','a','b']);assert.deepEqual(recentProjects(folders,recent).map(x=>x.id),['b','a','c']);assert.equal(folders[0].id,'a');assert.deepEqual(readRecentProjects('null'),{});
function harness(path,imports={}){
 const state=[],effects=[];let index=0,tree;const react={useState(v){const i=index++;if(!(i in state))state[i]=typeof v==='function'?v():v;return[state[i],v=>state[i]=typeof v==='function'?v(state[i]):v];},useMemo(fn){return fn();},useRef(v){const i=index++;return state[i]??(state[i]={current:v});},useEffect(fn){effects.push(fn);}};
 const jsx=(type,props)=>({type,props:props||{}}), scope={exports:{},require:name=>({'react':react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-dom':{createPortal:v=>v},'./mobile-model':{recentProjects,finishClock},...imports}[name]||{}),document:{activeElement:null,body:{style:{}}},window:{addEventListener(){},removeEventListener(){}},Date,Set,Map,setInterval(){return 1;},clearInterval(){}};
 vm.runInNewContext(ts.transpile(fs.readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),scope);
 function all(v){if(arguments.length===0)v=tree;if(!v)return[];if(Array.isArray(v))return v.flatMap(x=>all(x));if(typeof v!=='object')return[];return[v,...all(v.props?.children)];}
 return{render(p){index=0;tree=scope.exports.default(p);effects.length=0;return all();},all};
}
assert.deepEqual(recentProjects([{id:'17',name:'Movie 17'},{id:'10',name:'Movie 10'},{id:'2',name:'Movie 2'},{id:'1',name:'Movie 1'}],{}).map(x=>x.name),['Movie 1','Movie 2','Movie 10','Movie 17']);
assert.deepEqual(recentProjects([{id:'17',name:'Movie 17'},{id:'10',name:'Movie 10'},{id:'2',name:'Movie 2'},{id:'1',name:'Movie 1'}],{'17':100}).map(x=>x.name),['Movie 17','Movie 1','Movie 2','Movie 10'],'Recent selection stays ahead of natural numeric ordering');
const picker=harness('src/ProjectPicker.tsx');let changes=[],created=[],fail=false;
const props={folders,value:'a',recent,label:'Current project',onChange:id=>changes.push(id),onCreate:name=>{if(fail)throw Error('Storage full');created.push(name);}};
let nodes=picker.render(props),get=(fn)=>nodes.find(fn),select=()=>get(n=>n.type==='select');
assert.deepEqual(nodes.filter(n=>n.type==='option').map(n=>n.props.value),['','b','a','c']);
nodes=picker.render({...props,order:'oldest'});assert.deepEqual(nodes.filter(n=>n.type==='option').map(n=>n.props.value),['','c','a','b'],'Oldest-first affects the dropdown without moving New project or Unfiled');nodes=picker.render(props);
select().props.onChange({target:{value:'b'}});assert.deepEqual(changes,['b']);
get(n=>n.props?.['aria-label']==='New project').props.onClick();nodes=picker.render(props);
assert.equal(select().props.value,'a');assert.deepEqual(changes,['b'],'Opening new-project form never selects a sentinel or changes the project');
get(n=>n.type==='input').props.onChange({target:{value:' New film '}});nodes=picker.render(props);
fail=true;get(n=>n.type==='form').props.onSubmit({preventDefault(){}});nodes=picker.render(props);assert.ok(get(n=>n.props?.role==='alert'));assert.ok(get(n=>n.type==='form'),'Storage failure keeps project dialog open');
fail=false;get(n=>n.type==='form').props.onSubmit({preventDefault(){}});nodes=picker.render(props);assert.deepEqual(created,['New film']);assert.ok(!get(n=>n.type==='form'));
const navPicker=harness('src/ProjectPicker.tsx');let navChanges=[];const navProps={...props,navigation:true,onChange:id=>navChanges.push(id)};
let navNodes=navPicker.render(navProps);navNodes.find(n=>n.props?.['aria-label']==='Next project').props.onClick();assert.equal(navChanges.at(-1),'c');
navNodes=navPicker.render({...navProps,value:'c',recent:{...recent,c:500}});navNodes.find(n=>n.props?.['aria-label']==='Previous project').props.onClick();assert.equal(navChanges.at(-1),'a','Navigation remains stable while recency updates');
const queue=harness('src/QueueStrip.tsx',{'./timing':{queueRemaining,timeLabel:seconds=>seconds+' seconds'},'./useTimingHistory':{useTimingHistory:()=>[]},'./gallery-model':{galleryItems:items=>items.filter(j=>!j.hidden).slice().sort((a,b)=>a.created-b.created)},'./watched-media':{WATCHED_EVENT:'watched',isWatched:j=>!!j.watched},'./save-status':{SAVE_STATUS_EVENT:'saved',readyVideo:j=>!j.hidden&&j.state==='complete'&&j.mode!=='image'&&!!j.files?.length,saveStatus:j=>j.saved?'saved':j.skipped?'skipped':'pending'}});let opened;
const queued={id:'q',state:'unknown',base:'https://offline-pod',prompt:'',created:now,duration:4,quality:'high',aspect:'landscape',seed:0};
nodes=queue.render({jobs:[{...queued,id:'paused',state:'paused'},queued,{...queued,id:'private',hidden:true}],onOpen:job=>opened=job});
const strip=nodes.find(n=>n.props?.className==='global-queue-strip');assert.ok(strip);assert.match(JSON.stringify(strip),/1 shots left/);assert.match(JSON.stringify(strip),/Estimate unavailable/);nodes.find(n=>n.props?.className==='queue-strip-status').props.onClick();assert.equal(opened.id,'q');
assert.equal(queue.render({jobs:[{...queued,state:'paused'}],onOpen(){}}).length,0);
let preview,project;const ready={...queued,id:'ready',state:'complete',mode:'video',folder:'a',files:[{filename:'a.mp4'}]};const newest={...queued,id:'newest',folder:'b',created:now+5};nodes=queue.render({jobs:[{...ready,id:'watched',watched:true},ready,newest,{...ready,id:'secret',hidden:true}],onOpen(){},onPreview:j=>preview=j,onProject:j=>project=j});nodes.find(n=>n.props?.className==='queue-strip-preview').props.onClick();assert.equal(preview.id,'ready');nodes.find(n=>n.props?.className==='queue-strip-project').props.onClick();assert.equal(project.id,'newest');nodes=queue.render({jobs:[ready],onOpen(){},onPreview(){},onProject(){}});assert.ok(nodes.find(n=>n.props?.className==='global-queue-strip'),'Preview remains after queue finishes');let savedTarget;nodes=queue.render({jobs:[{...ready,id:'saved',saved:true},{...ready,id:'skipped',skipped:true},ready],onOpen(){},onPreview(){},onProject(){},onSave:j=>savedTarget=j});nodes.find(n=>n.props?.className==='queue-strip-unsaved').props.onClick();assert.equal(savedTarget.id,'ready');nodes=queue.render({jobs:[{...ready,saved:true,watched:true}],onOpen(){},onPreview(){},onProject(){},onSave(){}});assert.ok(nodes.find(n=>n.props?.className==='global-queue-strip'),'Zero pending remains visible');
console.log('Mobile controls: finish clock including midnight/unknown/overdue, recent-project ordering, inline new project success/storage failure, active queue navigation and paused/private exclusions passed.');

const named=[{id:'z',name:'zebra'},{id:'10',name:'Movie 10'},{id:'2',name:'movie 2'},{id:'a',name:'Alpha'}];
assert.deepEqual(recentProjects(named,{z:999},'az').map(x=>x.id),['a','2','10','z']);
assert.deepEqual(recentProjects(named,{a:999},'za').map(x=>x.id),['z','10','2','a']);
assert.equal(named[0].id,'z','Sorting keeps original project data untouched');
console.log('Project A–Z/Z–A: natural number order, case-insensitive names and independence from visit timestamps passed.');
