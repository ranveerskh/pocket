import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import assert from 'node:assert/strict';
function compile(file,imports={}){const scope={exports:{},require:name=>imports[name]||{},Date,Map,Set,Number,Math};vm.runInNewContext(ts.transpile(fs.readFileSync(file,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),scope);return scope.exports;}
const gallery=compile('src/gallery-model.ts');
function harness(local=true){
 const storage=new Map(),slots=[],effects=[],frames=new Map(),elements=new Map(),scrolls=[],feedState={scrollTop:0};let cursor=0,dirty=false,tree,frameId=0;
 const depsChanged=(a,b)=>!a||b.some((x,i)=>!Object.is(x,a[i]));
 const react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},useRef(initial){const i=cursor++;return slots[i]??(slots[i]={current:initial});},useMemo(fn,deps){const i=cursor++;if(depsChanged(slots[i]?.deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},useEffect(fn,deps){const i=cursor++;if(depsChanged(slots[i]?.deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}}};
 const jsx=(type,props)=>({type,props:props||{}});
 const imports={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-dom':{createPortal:x=>x},'./local-mode':{isLocal:local,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}},'./gallery-model':gallery,'./mobile-model':{finishClock:()=>null},'./timing':{queueRemaining:()=>({seconds:null,count:0}),queueClock:()=>'',mergeTimingSamples:()=>[],timingBucket:()=>'',timingStats:()=>null},'./useTimingHistory':{useTimingHistory:()=>[]},'./bulk-cancel':{canCancelBulk:()=>false},'./save-status':{SAVE_STATUS_EVENT:'saved',readyVideo:j=>j.state==='complete'&&j.mode!=='image'&&!!j.files?.length,isSkipped:()=>false,setSkipSaving:()=>{}}};
 const scope={exports:{},require:name=>imports[name]||{},Date,Map,Set,Number,Math,setInterval:()=>1,clearInterval:()=>{},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id),document:{body:{style:{}},activeElement:null,querySelector:()=>null,getElementById:id=>elements.get(id)},window:{addEventListener:()=>{},removeEventListener:()=>{},matchMedia:()=>({matches:true})}};
 vm.runInNewContext(ts.transpile(fs.readFileSync('src/ProjectWorkspace.tsx','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}),scope);
 function all(node){if(arguments.length===0)node=tree;if(!node)return[];if(Array.isArray(node))return node.flatMap(x=>all(x));if(typeof node!=='object')return[];return[node,...all(node.props?.children)];}
 function render(props){for(let n=0;n<40;n++){dirty=false;cursor=0;tree=scope.exports.default(props);elements.clear();for(const node of all())if(node.props?.className==='workspace-feed'&&node.props.ref)node.props.ref.current=feedState;for(const node of all())if(node.props?.id)elements.set(node.props.id,{scrollIntoView:()=>scrolls.push(node.props.id)});effects.splice(0).forEach(fn=>fn());if(dirty)continue;const next=[...frames.values()];frames.clear();next.forEach(fn=>fn());if(!dirty)return;}throw Error('Render loop');}
 return{render,all,storage,scrolls,feedState};
}
const noop=()=>{};let consumed=0;
const props={jobs:Array.from({length:30},(_,i)=>({id:'old-'+i,prompt:'Old image '+i,created:i+1,state:'complete',mode:'image',files:[]})),folders:[],folder:'',bulk:false,busy:false,composer:null,onFolder:noop,onMode:noop,onProjects:noop,onManage:noop,onReuse:noop,onCancel:async()=>{},cancelling:[],onCancelBulk:async()=>{},bulkCancelBusy:false,bulkCancelMessage:'',onReference:noop,onRecover:noop,recovering:false,onFocusConsumed:()=>consumed++};
const h=harness();h.render(props);
const by=(predicate)=>h.all().find(predicate);
const compose=()=>by(n=>n.props?.className==='button primary local-mobile-compose').props.onClick();
compose();h.render(props);assert.ok(by(n=>n.props?.className==='workspace-composer composer-mobile-open'));
h.render({...props,busy:true});h.render(props);assert.ok(by(n=>n.props?.className==='workspace-composer composer-mobile-open'),'A failed submission leaves composer open');
by(n=>n.props?.['aria-label']==='Sort scenes').props.onChange({target:{value:'oldest'}});h.render(props);assert.equal(h.storage.get('pocket-workspace-sort'),'oldest');
assert.ok(by(n=>n.props?.className==='workspace-view-menu'),'View contains sort and layout');
const job={id:'new-image',prompt:'New image',created:100,state:'queued',mode:'image',files:[]};
const next={...props,jobs:[job,...props.jobs],focusJobKey:'new-image'};h.render(next);
assert.ok(!by(n=>n.props?.className==='workspace-composer composer-mobile-open'));
assert.ok(by(n=>n.props?.id==='shot-new-image'),'New submission beyond the first page is revealed');
assert.equal(h.scrolls.at(-1),'shot-new-image');assert.equal(consumed,1);
h.render({...next,focusJobKey:undefined});assert.equal(consumed,1);
by(n=>n.props?.['aria-label']==='Sort scenes').props.onChange({target:{value:'newest'}});h.render({...next,focusJobKey:undefined});
const articles=h.all().filter(n=>n.type==='article');assert.equal(articles[0].props.id,'shot-new-image');
assert.equal(h.storage.get('pocket-workspace-sort'),'newest');
compose();h.render({...next,focusJobKey:undefined});const batch={...job,id:'pending-batch-0',batchId:'batch',batchIndex:0,state:'staging',created:200};h.render({...props,jobs:[batch,...next.jobs],bulk:true,busy:true});assert.ok(by(n=>n.props?.className==='workspace-composer composer-mobile-open'),'Bulk placeholders alone do not close the composer');const accepted={...batch,id:'accepted-batch-0',state:'queued'};h.render({...props,jobs:[accepted,...next.jobs],bulk:true,focusJobKey:'batch:0'});assert.equal(h.scrolls.at(-1),'shot-batch:0');assert.ok(!by(n=>n.props?.className==='workspace-composer composer-mobile-open'));
console.log('Workspace focus verified: failed submission stays open, successful submission closes and reveals its paginated card after changing View, one-time scroll, and persisted chronological sorting.');

for(const local of [true,false]){
 const view=harness(local);
 const clips=Array.from({length:30},(_,i)=>({id:'scene-'+i,prompt:'SCENE '+String(i+1).padStart(2,'0'),created:i+1,state:'complete',files:[{filename:i+'.mp4',subfolder:'video',type:'output'}]}));
 const project={...props,jobs:clips};view.render(project);
 const find=(fn)=>view.all().find(fn);
 assert.ok(find(n=>n.props?.['aria-label']==='Scene layout'));assert.ok(find(n=>n.props?.['aria-label']==='Sort scenes'));
 find(n=>n.props?.['aria-label']==='Play Scene 01'||n.props?.['aria-label']==='Preview Scene 01')?.props.onClick();
 // Use the first thumbnail regardless of the scene label formatting.
 if(!find(n=>n.props?.role==='dialog')){find(n=>n.props?.className==='shot-preview-button').props.onClick();view.render(project);}else view.render(project);
 assert.ok(find(n=>n.props?.role==='dialog'));
 assert.equal(find(n=>n.props?.['aria-label']==='Previous scene').props.disabled,true);
 for(let i=0;i<26;i++){find(n=>n.props?.['aria-label']==='Next scene').props.onClick();view.render(project);}
 assert.equal(find(n=>n.props?.preview===true).props.job.id,'scene-26','Next traverses all scenes, including unloaded cards');
 find(n=>n.props?.['aria-label']==='Close preview').props.onClick();view.render(project);
 assert.ok(find(n=>n.props?.id==='shot-scene-26'));assert.equal(view.scrolls.at(-1),'shot-scene-26','Close returns to current scene instead of the top');
 console.log((local?'Local':'RunPod')+' player navigation, shared sort/layout and return to paginated scene verified.');
}

const toolbar=harness();toolbar.render({...props,bulk:true,onPause:async()=>{},onResume:async()=>{}});
const nodes=toolbar.all();
assert.equal(nodes.filter(n=>n.props?.['aria-label']==='Find a scene').length,0);
const projectRow=nodes.find(n=>n.props?.className==='workspace-project-row');
assert.ok(projectRow);
assert.ok(nodes.some(n=>n.type==='option'&&n.props.value==='4'),'Four-column layout available');
const composeNode=nodes.find(n=>n.props?.className==='button primary local-mobile-compose');
assert.ok(composeNode.props.children.includes('Compose'),'Bulk mode still labels the action Compose');
assert.ok(!nodes.some(n=>n.props?.className==='button secondary workspace-queue-link'),'Redundant running badge removed');
console.log('Workspace toolbar: View menu, project row, compact Compose and four-column option verified.');

// Scene actions live in a portal, outside clipped/narrow grid cards.
const actions=harness(false);let reused='',referenced='',managed=0;
const actionProps={...props,jobs:[{...props.jobs[0],id:'image',state:'complete',files:[{filename:'image.png',subfolder:'',type:'output'}]},{...props.jobs[1],id:'video',mode:'video',files:[{filename:'video.mp4',subfolder:'',type:'output'}]}],onReuse:j=>reused=j.id,onReference:j=>referenced=j.id,onManage:()=>managed++};
const findAction=fn=>actions.all().find(fn),actionDialog=()=>findAction(n=>n.props?.role==='dialog'&&n.props?.['aria-label']?.startsWith('Actions for '));
actions.render(actionProps);
findAction(n=>n.props?.className==='text-button shot-more-trigger').props.onClick();actions.render(actionProps);
assert.ok(actionDialog());assert.equal(actions.all().filter(n=>n.props?.className==='panel shot-actions-dialog').length,1);
assert.ok(!actions.all().some(n=>n.type==='details'&&n.props?.className==='shot-more'));
const cards=actions.all().filter(n=>n.type==='article');
function inside(node,predicate){return !!node&&typeof node==='object'&&(predicate(node)||(Array.isArray(node)?node:node.props?.children?[node.props.children]:[]).some(child=>inside(child,predicate)));}
assert.ok(cards.every(card=>!inside(card,n=>n.props?.className==='panel shot-actions-dialog')),'Actions panel never sits inside an overflow-clipped card');
findAction(n=>n.type==='button'&&n.props?.children==='Reuse prompt').props.onClick();actions.render(actionProps);assert.equal(reused,'image');assert.ok(!actionDialog(),'Reuse closes actions before opening compose');
findAction(n=>n.props?.className==='text-button shot-more-trigger').props.onClick();actions.render(actionProps);findAction(n=>n.type==='button'&&n.props?.children==='Use as reference').props.onClick();actions.render(actionProps);assert.equal(referenced,'image');assert.ok(!actionDialog());
actions.all().filter(n=>n.props?.className==='text-button shot-more-trigger')[1].props.onClick();actions.render(actionProps);assert.ok(actionDialog());assert.ok(!findAction(n=>n.type==='button'&&n.props?.children==='Use as reference'),'Video does not offer image reference action');
findAction(n=>n.type==='button'&&n.props?.children==='Manage / move / delete').props.onClick();actions.render(actionProps);assert.equal(managed,1);assert.ok(!actionDialog());
findAction(n=>n.props?.className==='text-button shot-more-trigger').props.onClick();actions.render(actionProps);const backdrop=findAction(n=>n.props?.className==='modal-backdrop shot-actions-backdrop');const background={};backdrop.props.onClick({target:background,currentTarget:background});actions.render(actionProps);assert.ok(!actionDialog(),'Outside tap closes panel');
console.log('Scene actions: one unclipped portal panel, correct image/video actions, reuse/reference/manage callbacks and outside dismissal verified.');

const tabWorkspace=harness(false);const topProps={...props,navigationKey:1};tabWorkspace.render(topProps);tabWorkspace.feedState.scrollTop=750;
tabWorkspace.render(topProps);assert.equal(tabWorkspace.feedState.scrollTop,750,'Queue rerenders do not reset the feed while reading');
tabWorkspace.render({...topProps,navigationKey:2});assert.equal(tabWorkspace.feedState.scrollTop,0,'Tapping the Workspace tab resets its nested feed');
tabWorkspace.feedState.scrollTop=900;tabWorkspace.all().find(n=>n.props?.className==='workspace-feed').props.onScroll({currentTarget:tabWorkspace.feedState});
const returned=harness(false);returned.render(topProps);assert.equal(returned.feedState.scrollTop,0,'Returning from another tab starts at the first scene');
console.log('Workspace tab scrolling: reset on explicit tab visit, no old RunPod position restore, stable scroll during ordinary queue updates.');
