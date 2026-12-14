import {database} from './media-db.ts';
import {deviceResetting} from './reset-state.ts';
import {referenceFileURL, type Character} from './reference-model.ts';

export type ReferenceCopy = {
  id: string; name: string; characterIds: string[]; image?: Blob; audio?: Blob;
  imageName?: string; audioName?: string; audioSeconds?: number; savedAt: number; collection?: string;
};
export type ReferenceFiles = {image?: File | null; audio?: File | null};
const STORE = 'reference-copies';
export const REFERENCE_COPY_EVENT = 'pocket-reference-copies-changed';
function notify() { if (typeof window !== 'undefined' && !deviceResetting) window.dispatchEvent(new Event(REFERENCE_COPY_EVENT)); }
async function read<T>(run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly'), request = run(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export const listReferenceCopies = () => read<ReferenceCopy[]>(store => store.getAll());
export const getReferenceCopy = (id: string) => read<ReferenceCopy | undefined>(store => store.get(id));
async function write(run: (store: IDBObjectStore, fail: (error: unknown) => void) => void) {
  const db = await database();
  if (deviceResetting) throw Error('Device reset in progress.');
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    let failure: unknown;
    const fail = (error: unknown) => { failure = error; try { tx.abort(); } catch { reject(error); } };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure || tx.error || Error('Could not save references on this device.'));
    tx.onerror = () => {};
    try { run(tx.objectStore(STORE), fail); } catch (error) { fail(error); }
  });
  notify();
}
export const deleteReferenceCopies = (ids: string[]) => write(store => {
  // Delete only the confirmed IDs, atomically. A reference saved by another
  // tab after confirmation must not be swept up by a blanket store.clear().
  for (const id of new Set(ids)) store.delete(id);
});
export const deleteReferenceCopy = (id: string) => deleteReferenceCopies([id]);
function checkedFile(file: Blob | null | undefined) {
  if (file && (!file.size || file.size > 15 * 1024 * 1024)) throw Error('Each reference file must be non-empty and under 15 MB.');
}
export async function saveReferenceCopy(character: Character, files: ReferenceFiles) {
  checkedFile(files.image); checkedFile(files.audio);
  if (!files.image && !files.audio) throw Error('Choose a photo or voice to save.');
  const row: ReferenceCopy = {
    id: character.id, name: character.name, characterIds: [character.id],
    image: files.image || undefined, imageName: files.image?.name,
    audio: files.audio || undefined, audioName: files.audio?.name,
    audioSeconds: files.audio ? character.audioSeconds : undefined, savedAt: Date.now(),
  };
  await write((store, fail) => {
    const request = store.get(row.id);
    request.onsuccess = () => {
      try {
        row.collection = request.result?.collection;
        row.characterIds = [...new Set([...(request.result?.characterIds || []), character.id])];
        store.put(row);
      } catch (error) { fail(error); }
    };
  });
  return row;
}
export function copyForCharacter(copies: ReferenceCopy[], character: Character) {
  return copies.find(copy => copy.characterIds.includes(character.id));
}
export function hasCompleteReferenceCopy(copy: ReferenceCopy | undefined, character: Character) {
  return !!copy && (!character.image || !!copy.image) && (!character.audio || !!copy.audio);
}
export async function renameReferenceCopy(character: Character, copy: ReferenceCopy) {
  // Read/modify/write in one transaction so a rename cannot lose a concurrent
  // restore's alias or recreate a device copy removed in another tab.
  await write((store, fail) => {
    const request = store.get(copy.id);
    request.onsuccess = () => { try { if (request.result) store.put({...request.result, name: character.name}); } catch (error) { fail(error); } };
  });
}
export async function linkReferenceCopy(id: string, characterId: string) {
  await write((store, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const row = request.result as ReferenceCopy | undefined;
      try { if (row) store.put({...row, characterIds: [...new Set([...row.characterIds, characterId])]}); }
      catch (error) { fail(error); }
    };
  });
}
export async function cacheUploadedReference(character: Character, signal?: AbortSignal) {
  const existing = copyForCharacter(await listReferenceCopies(), character);
  if (hasCompleteReferenceCopy(existing, character)) return existing!;
  async function download(path: string, kind: 'image' | 'audio') {
    const response = await fetch(referenceFileURL(character.base, path), {signal});
    if (!response.ok) throw Error('Original reference is unavailable on this pod. Choose its original photo or voice again.');
    const mime = response.headers.get('content-type')?.split(';')[0] || '';
    const allowed = kind === 'image' ? ['image/jpeg', 'image/png', 'image/webp'] : ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/flac', 'audio/x-flac', 'audio/ogg', 'audio/webm'];
    if (!allowed.includes(mime) && mime !== 'application/octet-stream') { await response.body?.cancel(); throw Error('Pod returned a page instead of a reference file.'); }
    // Bound reads before writing to IndexedDB; an unexpected response must not
    // consume unbounded device memory or be reported as a saved reference.
    const reader = response.body?.getReader();
    if (!reader) throw Error('Original reference is empty.');
    const chunks: Uint8Array<ArrayBuffer>[] = []; let size = 0;
    try {
      while (true) {
        const {done, value} = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 15 * 1024 * 1024) { await reader.cancel(); throw Error('Reference must be under 15 MB.'); }
        chunks.push(new Uint8Array(value));
      }
    } finally { reader.releaseLock(); }
    const name = path.split('/').pop()!;
    const inferred = kind === 'image' ? /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg' : /\.mp3$/i.test(name) ? 'audio/mpeg' : /\.m4a$/i.test(name) ? 'audio/mp4' : /\.flac$/i.test(name) ? 'audio/flac' : /\.ogg$/i.test(name) ? 'audio/ogg' : /\.webm$/i.test(name) ? 'audio/webm' : /\.aac$/i.test(name) ? 'audio/aac' : 'audio/wav';
    const file = new File(chunks, name, {type: mime === 'application/octet-stream' ? inferred : mime});
    checkedFile(file); return file;
  }
  const image = character.image ? await download(character.image, 'image') : undefined;
  const audio = character.audio ? await download(character.audio, 'audio') : undefined;
  signal?.throwIfAborted();
  // Commit both assets together: a photo alone must not claim that its missing
  // voice is protected. No original pod address or metadata is rewritten.
  return saveReferenceCopy(character, {image, audio});
}

export async function setReferenceCollection(id: string, collection: string) {
  await write((store, fail) => {
    const request = store.get(id);
    request.onsuccess = () => { try { if (request.result) store.put({...request.result, collection: collection.trim().slice(0,60)}); } catch (error) { fail(error); } };
  });
}
// One transaction: insufficient storage never leaves a half-imported library.
export async function importReferenceCopies(rows: ReferenceCopy[]) {
  await write(store => { for (const row of rows) store.add(row); });
}
