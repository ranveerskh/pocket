import 'fake-indexeddb/auto';
import {IDBObjectStore} from 'fake-indexeddb';
import assert from 'node:assert/strict';
import {getStored, closeMediaDatabase, database} from '../src/media-db.ts';
import {saveReferenceCopy, listReferenceCopies, getReferenceCopy, copyForCharacter, hasCompleteReferenceCopy, cacheUploadedReference, renameReferenceCopy, deleteReferenceCopy, deleteReferenceCopies} from '../src/reference-copies.ts';
import {saveReferenceUpload, restoreReferenceCopy} from '../src/reference-import.ts';
import {currentCharacterIds, characterReferences} from '../src/reference-model.ts';
import {eraseDeviceStorage} from '../src/device-storage-reset.ts';

// Start with a real v1 IndexedDB layout: adding the reference store must leave
// existing media intact. fake-indexeddb exercises actual transactions/upgrades.
const initial = await new Promise((resolve, reject) => {
  const request = indexedDB.open('pocket-device-media', 1);
  request.onupgradeneeded = () => { const store = request.result.createObjectStore('media', {keyPath: 'id'}); store.createIndex('owner', 'owner'); };
  request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
});
await new Promise((resolve, reject) => {
  const tx = initial.transaction('media', 'readwrite');
  tx.objectStore('media').put({id: 'old-video', owner: 'job-old', hidden: false, size: 5, mime: 'video/mp4', blob: new Blob(['video'], {type: 'video/mp4'})});
  tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
});
initial.close();
const oldBase = 'https://old-pod-8188.proxy.runpod.net', newBase = 'https://new-pod-8188.proxy.runpod.net';
const photo = new File(['actual photo bytes'], 'Emma.png', {type: 'image/png'});
const voice = new File(['actual voice bytes'], 'Emma.wav', {type: 'audio/wav'});
const old = {id: 'emma-original', name: 'Emma Young', base: oldBase, image: 'old/emma.png', audio: 'old/emma.wav', audioSeconds: 4};
const snapshot = structuredClone(old), previousFetch = globalThis.fetch;
let calls = [], failAudio = false;
globalThis.fetch = async (_url, options) => {
  const base = options.body.get('base'), kind = options.body.get('kind'), file = options.body.get(kind);
  calls.push({base, kind, bytes: await file.text(), name: file.name});
  if (failAudio && kind === 'audio') return Response.json({error: 'Test upload failed'}, {status: 503});
  return Response.json({name: base === newBase ? 'new-' + file.name : file.name, subfolder: 'refs'});
};
try {
  const copy = await saveReferenceCopy(old, {image: photo, audio: voice});
  assert.equal((await database()).version, 3);
  assert.ok((await database()).objectStoreNames.contains('posters'));
  assert.equal(await (await getStored('old-video')).blob.text(), 'video');
  assert.equal(calls.length, 0, 'Offline saves never contact a pod');
  assert.equal(await copy.image.text(), 'actual photo bytes');
  await closeMediaDatabase();
  const restoredLocal = await getReferenceCopy(old.id);
  assert.equal(await restoredLocal.audio.text(), 'actual voice bytes');
  assert.equal(restoredLocal.audioSeconds, 4);
  assert.equal(restoredLocal.imageName, 'Emma.png');
  assert.ok(hasCompleteReferenceCopy(restoredLocal, old));
  console.log('Reference device storage: v1-to-v2 upgrade keeps gallery media; photo/voice bytes, names and durations survive database close/reopen; offline save makes no pod request.');

  // Verify transaction order using the actual database from within fetch.
  const durable = {id: 'new-upload', name: 'Sophie', base: oldBase, audioSeconds: 3};
  const request = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const saved = await getReferenceCopy(durable.id);
    assert.ok(saved?.image && saved?.audio, 'Both local assets commit before any upload');
    return request(...args);
  };
  const saved = await saveReferenceUpload(durable, {image: photo, audio: voice});
  assert.equal(saved.image, 'refs/Emma.png');
  assert.equal(saved.audio, 'refs/Emma.wav');
  globalThis.fetch = request;

  failAudio = true;
  await assert.rejects(saveReferenceUpload({...durable, id: 'failed-upload'}, {image: photo, audio: voice}), /Test upload failed/);
  assert.equal(await (await getReferenceCopy('failed-upload')).image.text(), 'actual photo bytes');
  assert.equal(await (await getReferenceCopy('failed-upload')).audio.text(), 'actual voice bytes');
  failAudio = false;
  const put = IDBObjectStore.prototype.put, beforeQuota = calls.length;
  IDBObjectStore.prototype.put = function (...args) { if (this.name === 'reference-copies') throw new DOMException('Device full', 'QuotaExceededError'); return put.apply(this, args); };
  try { await assert.rejects(saveReferenceUpload({...durable, id: 'quota'}, {image: photo}), {name: 'QuotaExceededError'}); }
  finally { IDBObjectStore.prototype.put = put; }
  assert.equal(calls.length, beforeQuota, 'A failed device save cannot silently continue uploading');
  assert.equal(await getReferenceCopy('quota'), undefined);
  console.log('Reference durability: local transaction commits before network; upload failures keep both files; storage-full errors prevent upload and false saved state.');

  const next = await restoreReferenceCopy(restoredLocal, newBase, [old], 'Emma Young', 'emma-new');
  assert.deepEqual(old, snapshot, 'Migration never changes old metadata or historical pod paths');
  assert.equal(next.id, 'emma-new');
  assert.equal(next.base, newBase);
  assert.equal(next.image, 'refs/new-Emma.png');
  assert.equal(next.audio, 'refs/new-Emma.wav');
  assert.equal(next.audioSeconds, 4);
  assert.deepEqual(currentCharacterIds([old, next], [old.id, next.id], oldBase), [old.id]);
  assert.deepEqual(currentCharacterIds([old, next], [old.id, next.id], newBase), [next.id]);
  const refs = characterReferences([old, next], [next.id], newBase);
  assert.equal(refs.images[0].name, 'Emma Young');
  assert.equal(refs.audios[0].seconds, 4);
  const linked = await getReferenceCopy(old.id);
  assert.deepEqual(linked.characterIds, ['emma-original', 'emma-new']);
  assert.equal(copyForCharacter(await listReferenceCopies(), next).id, old.id, 'Restored aliases reuse the same device files');
  const again = await restoreReferenceCopy(linked, newBase, [old, next], 'Emma Young', 'must-not-be-used');
  assert.equal(again.id, next.id, 'Retry on this pod preserves its metadata ID');
  const beforeConflict = calls.length;
  await assert.rejects(restoreReferenceCopy(linked, newBase, [{id: 'unrelated', name: 'EMMA YOUNG', base: newBase, image: 'keep.png'}], 'Emma Young', 'new-id'), /already exists/);
  assert.equal(calls.length, beforeConflict);
  assert.ok(calls.every(call => [oldBase, newBase].includes(call.base)));
  console.log('Pod migration: photo/voice/name reuse, per-pod IDs and selection, immutable historical paths, stable retry IDs, device-file reuse and duplicate-name rejection passed.');

  // Cache old uploaded files only while they really exist; HTML/missing files
  // must not masquerade as locally protected references.
  const original = {...old, id: 'cache-original'};
  let missingVoice = true, html = false;
  globalThis.fetch = async url => {
    const params = new URL(url, 'https://studio.test').searchParams;
    assert.equal(params.get('base'), oldBase);
    if (html) return new Response('<html>not media</html>', {headers: {'Content-Type': 'text/html'}});
    if (params.get('filename').endsWith('.wav') && missingVoice) return new Response(null, {status: 404});
    return new Response(params.get('filename').endsWith('.wav') ? voice : photo, {headers: {'Content-Type': params.get('filename').endsWith('.wav') ? 'audio/wav' : 'image/png'}});
  };
  await assert.rejects(cacheUploadedReference(original), /unavailable/);
  assert.equal(await getReferenceCopy(original.id), undefined, 'Missing voice cannot leave a misleading complete backup');
  missingVoice = false; html = true;
  await assert.rejects(cacheUploadedReference(original), /page instead/);
  assert.equal(await getReferenceCopy(original.id), undefined);
  html = false;
  await cacheUploadedReference(original);
  assert.equal(await (await getReferenceCopy(original.id)).audio.text(), 'actual voice bytes');
  await renameReferenceCopy({...original, name: 'Emma Present'}, await getReferenceCopy(original.id));
  assert.equal((await getReferenceCopy(original.id)).name, 'Emma Present');
  assert.equal(await (await getReferenceCopy(original.id)).image.text(), 'actual photo bytes');

  const controller = new AbortController();
  globalThis.fetch = async () => { controller.abort(); return Response.json({name: 'not-committed.png'}); };
  await assert.rejects(restoreReferenceCopy(linked, newBase, [], 'Emma', 'aborted-id', controller.signal), {name: 'AbortError'});
  assert.ok(!(await getReferenceCopy(old.id)).characterIds.includes('aborted-id'));
  assert.equal(await (await getReferenceCopy(old.id)).image.text(), 'actual photo bytes');
  console.log('Existing references: missing/HTML media rejected, photo-plus-voice saved atomically, rename retains bytes and aborted pod changes never link the wrong record.');

  await deleteReferenceCopy(original.id);
  assert.equal(await getReferenceCopy(original.id), undefined);
  assert.equal(await (await getStored('old-video')).blob.text(), 'video', 'Deleting reference copies keeps gallery media');
  assert.deepEqual(old, snapshot);
  await saveReferenceCopy({id:'delete-a',name:'A',base:''},{image:photo});
  await saveReferenceCopy({id:'delete-b',name:'B',base:''},{audio:voice});
  await saveReferenceCopy({id:'keep-new',name:'Saved in another tab',base:''},{image:photo});
  const beforeDeleteCalls = calls.length;
  await deleteReferenceCopies(['delete-a','delete-b','delete-a']);
  assert.equal(await getReferenceCopy('delete-a'),undefined);
  assert.equal(await getReferenceCopy('delete-b'),undefined);
  assert.ok(await getReferenceCopy('keep-new'),'Bulk deletion only removes the confirmed IDs');
  assert.equal(await (await getStored('old-video')).blob.text(),'video','Bulk reference deletion preserves gallery media');
  assert.equal(calls.length,beforeDeleteCalls,'Deleting device reference copies never contacts a pod');
  const originalDelete=IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.delete=function(id){if(id==='keep-new')throw Error('Test deletion failure');return originalDelete.call(this,id);};
  try {
    await saveReferenceCopy({id:'rollback-a',name:'Rollback',base:''},{image:photo});
    await assert.rejects(deleteReferenceCopies(['rollback-a','keep-new']),/Test deletion failure/);
    assert.ok(await getReferenceCopy('rollback-a'),'Failed bulk deletion rolls the whole transaction back');
    assert.ok(await getReferenceCopy('keep-new'));
  } finally { IDBObjectStore.prototype.delete=originalDelete; }
  console.log('Bulk device reference deletion: confirmed IDs only, atomic rollback, gallery preservation and zero pod requests passed.');
  await closeMediaDatabase();
  const storage = {length: 0, key: () => null, removeItem: () => {}};
  await eraseDeviceStorage(false, storage, name => new Promise((resolve, reject) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = resolve; r.onerror = () => reject(r.error); r.onblocked = () => reject(Error('blocked')); }));
  assert.deepEqual(await listReferenceCopies(), [], 'Erase this device removes reference bytes in the existing media database');
  console.log('Device-only deletion and complete device-data erasure passed. All pod requests mocked; no real files, paid pods, generation or power actions touched.');
} finally { globalThis.fetch = previousFetch; await closeMediaDatabase(); }
