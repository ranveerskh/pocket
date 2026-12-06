import {makeZip, readZip} from './project-archive.ts';
import type {ReferenceCopy} from './reference-copies.ts';
const imageTypes = new Set(['image/jpeg','image/png','image/webp']);
const audioTypes = new Set(['audio/wav','audio/x-wav','audio/wave','audio/mpeg','audio/mp3','audio/mp4','audio/x-m4a','audio/aac','audio/flac','audio/x-flac','audio/ogg','audio/webm']);
function text(value: unknown, max: number) { return typeof value === 'string' && value.length <= max && !!value.trim() && !/[\r\n|]/.test(value); }
type Asset = {path:string;name:string;mime:string};
type Row = {name:string;collection?:string;audioSeconds?:number;image?:Asset;audio?:Asset};
export async function exportReferences(copies: ReferenceCopy[]) {
  if (!copies.length || copies.length > 250) throw Error('Export between 1 and 250 device references at a time.');
  const entries:{name:string;blob:Blob}[] = [], rows:Row[]=[];
  for (const [index, copy] of copies.entries()) {
    const row:Row = {name:copy.name, collection:copy.collection, audioSeconds:copy.audioSeconds};
    for (const kind of ['image','audio'] as const) {
      const blob=copy[kind]; if (!blob) continue;
      if (!blob.size || blob.size>15*1024*1024 || !(kind==='image'?imageTypes:audioTypes).has(blob.type)) throw Error('Unsupported or oversized reference: '+copy.name);
      const path='references/'+index+'-'+kind;
      entries.push({name:path,blob}); row[kind]={path,name:copy[kind==='image'?'imageName':'audioName'] || (kind==='image'?'photo':'voice'),mime:blob.type};
    }
    if (!row.image && !row.audio) throw Error('Missing reference files: '+copy.name);
    rows.push(row);
  }
  entries.unshift({name:'references.json',blob:new Blob([JSON.stringify({format:'pocket-studio-references',version:1,references:rows})],{type:'application/json'})});
  return new File([await makeZip(entries)],'Pocket_References.zip',{type:'application/zip'});
}
export async function readReferenceArchive(file:Blob):Promise<ReferenceCopy[]> {
  const zip=await readZip(file), manifest=zip.entries.get('references.json');
  if (!manifest || manifest.size>1024*1024) throw Error('Choose a Pocket Studio references ZIP.');
  const data=JSON.parse(await (await zip.read('references.json')).text());
  if (data?.format!=='pocket-studio-references' || data.version!==1 || !Array.isArray(data.references) || !data.references.length || data.references.length>250) throw Error('Unsupported references backup.');
  const rows:ReferenceCopy[]=[],used=new Set<string>();
  for (const item of data.references) {
    if (!item || !text(item.name,60) || (item.collection!==undefined && (typeof item.collection!=='string' || item.collection.length>60))) throw Error('Invalid reference name or collection.');
    const row:ReferenceCopy={id:'reference-import-'+crypto.randomUUID(),name:item.name.trim(),collection:item.collection,characterIds:[],savedAt:Date.now()};
    for (const kind of ['image','audio'] as const) {
      const asset=item[kind]; if (asset===undefined) continue;
      if (!asset || typeof asset.path!=='string' || !/^references\/[0-9]+-(image|audio)$/.test(asset.path) || !asset.path.endsWith('-'+kind) || used.has(asset.path) || !text(asset.name,255) || /[\\/]/.test(asset.name) || !(kind==='image'?imageTypes:audioTypes).has(asset.mime)) throw Error('Invalid reference asset.');
      used.add(asset.path); const entry=zip.entries.get(asset.path);
      if (!entry || !entry.size || entry.size>15*1024*1024) throw Error('Missing or oversized reference file.');
      row[kind]=await zip.read(asset.path,asset.mime); row[kind==='image'?'imageName':'audioName']=asset.name;
    }
    if (!row.image && !row.audio) throw Error('Reference has no files.');
    if (row.audio) { if (typeof item.audioSeconds!=='number' || !Number.isFinite(item.audioSeconds) || item.audioSeconds<2 || item.audioSeconds>15) throw Error('Invalid voice duration.'); row.audioSeconds=item.audioSeconds; }
    rows.push(row);
  }
  if (zip.entries.size!==used.size+1) throw Error('Unexpected files in references backup.');
  return rows;
}
